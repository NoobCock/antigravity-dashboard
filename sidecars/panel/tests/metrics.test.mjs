import test from 'node:test';
import assert from 'node:assert/strict';
import { trajectoryMetrics, quotaMetrics, seconds } from '../metrics.mjs';
import { compactHistoricalStep } from '../trajectory-reader.mjs';
import { countdown } from '../format.mjs';
import { MetricsStore } from '../store.mjs';

const chat = (id, tokens, duration, thinking = '100') => ({ chatModel: { usage: { messageId: id, inputTokens:'1000', outputTokens:String(Number(tokens)+Number(thinking)), responseOutputTokens:String(tokens), thinkingOutputTokens:thinking }, streamingDuration:duration, timeToFirstToken:'2s' } });

test('TPS uses visible response tokens and weights by stream time, excluding TTFT and thinking', () => {
  const data = trajectoryMetrics({ trajectory:{ generatorMetadata:[chat('a',100,'1s'),chat('b',200,'4s')],steps:[] } });
  assert.equal(data.tps,60); assert.equal(data.latestTps,50);
  assert.equal(data.modelSeconds,9); assert.equal(data.ttftSeconds,2);
  assert.equal(data.counts.output,500); assert.equal(data.counts.responseOutput,300);
});
test('duplicate request metadata and missing/zero duration never inflate speed', () => {
  const a = chat('a',100,'2s');
  const data = trajectoryMetrics({ trajectory:{generatorMetadata:[a,a,chat('b',500,'0s'),chat('c',500,undefined)]} });
  assert.equal(data.requests,3); assert.equal(data.measuredRequests,1); assert.equal(data.tps,50); assert.equal(data.missingTiming,2);
  assert.equal(trajectoryMetrics({trajectory:{}}).tps,null);
});
test('overlapping tool execution is counted once, including tools without toolCall metadata', () => {
  const data = trajectoryMetrics({trajectory:{steps:[
    {type:'CORTEX_STEP_TYPE_SEARCH_WEB',metadata:{startedAt:'2026-10-06T08:00:00Z',completedAt:'2026-10-06T08:00:04Z'}},
    {type:'CORTEX_STEP_TYPE_RUN_COMMAND',metadata:{startedAt:'2026-10-06T08:00:02Z',completedAt:'2026-10-06T08:00:06Z'}},
    {type:'CORTEX_STEP_TYPE_PLANNER_RESPONSE',metadata:{startedAt:'2026-10-06T08:00:00Z',completedAt:'2026-10-06T08:00:20Z'}},
  ]}});
  assert.equal(data.toolSeconds,6);
});
test('quota zero is real, omitted/invalid balances stay unknown, model groups stay distinct', () => {
  const data = quotaMetrics({response:{groups:[
    {displayName:'Gemini',buckets:[{bucketId:'gemini-5h',window:'5h',remainingFraction:0,resetTime:'2026-10-06T12:00:00Z'}]},
    {displayName:'Claude',buckets:[{bucketId:'3p-weekly',window:'weekly',remainingFraction:1.5}]},
  ]}},Date.parse('2026-10-06T08:00:00Z'));
  assert.equal(data[0].id,'gemini'); assert.equal(data[0].windows['5h'].remaining,0);
  assert.equal(data[0].windows.weekly.available,false); assert.equal(data[1].windows.weekly.remaining,null);
});
test('countdown reaches waiting state, never asserts that an expired balance has refilled', () => {
  const now = Date.parse('2026-10-06T08:00:00Z');
  assert.equal(countdown('2026-10-06T08:00:01Z',now),'00:00:01');
  assert.equal(countdown('2026-10-06T08:00:00Z',now),'等待刷新');
  assert.equal(countdown('2026-10-13T09:02:03Z',now),'7天 01:02:03');
  assert.equal(countdown(null,now),'—');
  assert.equal(seconds({seconds:'2',nanos:500000000}),2.5);
});
test('account switch clears old quota before a new account fails to load', async () => {
  let email = 'a@example.test', broken = false;
  const client = { call:async name => {
    if(name === 'GetUserStatus') return {userStatus:{email}};
    if(broken) throw new Error('quota unavailable');
    return {response:{groups:[{displayName:'A',buckets:[]}]}};
  }};
  const store = new MetricsStore(client); await store.refreshQuota(true);
  assert.equal(store.quota[0].name,'A'); email = 'b@example.test'; broken = true;
  await assert.rejects(store.refreshQuota(true)); assert.equal(store.quota,null); assert.equal(store.quotaAt,0);
});
test('refreshQuota catches account switches and passed resets without waiting 60s', async () => {
  let email = 'a@example.test', pct = 0.2, resetAt = new Date(Date.now() - 1000).toISOString(), quotaCalls = 0;
  const client = { call: async name => {
    if (name === 'GetUserStatus') return { userStatus: { email } };
    quotaCalls++;
    return { response: { groups: [{ displayName: 'Gemini', buckets: [{ bucketId: 'gemini-5h', window: '5h', remainingFraction: pct, resetTime: resetAt }] }] } };
  }};
  const store = new MetricsStore(client);
  await store.refreshQuota(false);
  assert.equal(quotaCalls, 1);
  // Simulate 4.5s elapsed after expired resetAt -> refreshes without force=true
  store.identityAt = Date.now() - 4500;
  store.quotaAt = Date.now() - 4500;
  pct = 0.98;
  resetAt = new Date(Date.now() + 18000000).toISOString();
  await store.refreshQuota(false);
  assert.equal(quotaCalls, 2);
  assert.equal(store.quota[0].windows['5h']?.remaining ?? store.quota[0].windows.weekly?.remaining, 0.98);
  // Simulate 4.5s elapsed after account switch (even when resetAt is in future) -> clears & refreshes
  email = 'b@example.test';
  pct = 0.6;
  store.identityAt = Date.now() - 4500;
  await store.refreshQuota(false);
  assert.equal(quotaCalls, 3);
  assert.equal(store.quota[0].windows['5h']?.remaining ?? store.quota[0].windows.weekly?.remaining, 0.6);
});
test('RPC errors do not replace a cached quota with made-up percentages', async () => {
  const client = {discover:async()=>{throw new Error('offline');}};
  const store = new MetricsStore(client);store.quota=[{id:'saved'}];store.quotaAt=1000;
  const snapshot = await store.snapshot();assert.equal(snapshot.connection,'stale');assert.equal(snapshot.groups[0].id,'saved');assert.equal(snapshot.speed,null);
});
test('liveTiming tracks active tool and active model starts without double-counting completed intervals, and returns tpsHistory', () => {
  const runningTool = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', metadata: { startedAt: '2026-11-27T11:45:00Z', completedAt: '2026-11-27T11:45:05Z' } },
        { type: 'CORTEX_STEP_TYPE_GENERIC', metadata: { startedAt: '2026-11-27T11:45:03Z', toolCall: true } },
      ],
      generatorMetadata: [chat('a', 100, '2s'), chat('b', 300, '3s')],
    },
  });
  assert.equal(runningTool.liveTiming.isRunning, true);
  assert.equal(runningTool.liveTiming.activeToolStartedAt, '2026-11-27T11:45:05.000Z');
  assert.equal(runningTool.liveTiming.activeModelStartedAt, null);
  assert.deepEqual(runningTool.tpsHistory, [{ tps: 50, duration: 4 }, { tps: 80, duration: 5 }]);

  const runningModel = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata: { createdAt: '2026-11-27T11:46:00Z' } },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(runningModel.liveTiming.isRunning, true);
  assert.equal(runningModel.liveTiming.activeToolStartedAt, null);
  assert.equal(runningModel.liveTiming.activeModelStartedAt, '2026-11-27T11:46:00.000Z');

  const idle = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_IDLE',
    trajectory: { steps: [{ type: 'CORTEX_STEP_TYPE_GENERIC', metadata: { startedAt: '2026-11-27T11:45:03Z', toolCall: true } }], generatorMetadata: [] },
  });
  assert.equal(idle.liveTiming.isRunning, false);
  assert.equal(idle.liveTiming.activeToolStartedAt, null);
  assert.equal(idle.liveTiming.activeModelStartedAt, null);
});

test('thinking PLANNER_RESPONSE (GENERATING) counts as Model time with liveStream even with cleared/queued/background tools', () => {
  // 1. Active thinking PLANNER_RESPONSE + historical CLEARED tools without completedAt
  const thinkingWithCleared = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_GENERIC', status: 'CORTEX_STEP_STATUS_CLEARED', metadata: { createdAt: '2026-11-24T11:10:28Z', startedAt: '2026-11-24T11:10:51Z', toolCall: true } },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-11-28T05:37:14Z', completedAt: '2026-11-28T05:37:18Z', toolCall: true } },
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_GENERATING',
          metadata: { createdAt: '2026-11-28T05:37:19Z', viewableAt: '2026-11-28T05:37:26Z' },
          plannerResponse: { thinking: 'Reasoning about shader startup pipeline...', response: '', toolCalls: [] },
        },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(thinkingWithCleared.liveTiming.isRunning, true);
  assert.equal(thinkingWithCleared.liveTiming.activeModelStartedAt, '2026-11-28T05:37:19.000Z');
  assert.equal(thinkingWithCleared.liveTiming.activeToolStartedAt, null);
  assert.equal(thinkingWithCleared.liveStream?.stepIndex, 3);
  assert.equal(thinkingWithCleared.liveStream?.startedAt, '2026-11-28T05:37:26.000Z');
  assert.ok(thinkingWithCleared.liveStream?.bytes > 20);
  assert.equal(thinkingWithCleared.liveStream?.hasFirstToken, true);

  // 2. Brief gap right after a completed tool before next PLANNER_RESPONSE exists, with CLEARED tool in same turn
  const postToolGapWithCleared = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_GENERIC', status: 'CORTEX_STEP_STATUS_CLEARED', metadata: { createdAt: '2026-11-28T05:30:00Z', startedAt: '2026-11-28T05:30:01Z', toolCall: true } },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-11-28T05:37:14Z', completedAt: '2026-11-28T05:37:18Z', toolCall: true } },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(postToolGapWithCleared.liveTiming.activeToolStartedAt, null);
  assert.equal(postToolGapWithCleared.liveTiming.activeModelStartedAt, '2026-11-28T05:37:18.000Z');

  // 3. Queued tool step created mid-stream (createdAt only, no startedAt) while PLANNER_RESPONSE is GENERATING
  const queuedToolMidStream = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_GENERATING',
          metadata: { createdAt: '2026-11-28T05:36:53Z', viewableAt: '2026-11-28T05:37:06Z' },
          plannerResponse: { thinking: 'Calling tools...', response: '', toolCalls: [{ name: 'mcp_tool' }] },
        },
        { type: 'CORTEX_STEP_TYPE_MCP_TOOL', status: 'CORTEX_STEP_STATUS_PENDING', metadata: { createdAt: '2026-11-28T05:37:09Z', toolCall: true } },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(queuedToolMidStream.liveTiming.activeToolStartedAt, null);
  assert.equal(queuedToolMidStream.liveTiming.activeModelStartedAt, '2026-11-28T05:36:53.000Z');
  assert.equal(queuedToolMidStream.liveStream?.stepIndex, 1);

  // 4. Concurrent background RUN_COMMAND while newer PLANNER_RESPONSE is actively thinking
  const bgToolPlusThinking = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_RUNNING', metadata: { startedAt: '2026-11-28T05:32:20Z', toolCall: true } },
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_GENERATING',
          metadata: { createdAt: '2026-11-28T05:32:33Z', viewableAt: '2026-11-28T05:32:41Z' },
          plannerResponse: { thinking: 'Continuing analysis while command runs in background', response: '' },
        },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(bgToolPlusThinking.liveTiming.activeModelStartedAt, '2026-11-28T05:32:33.000Z');
  assert.equal(bgToolPlusThinking.liveTiming.activeToolStartedAt, null);
  assert.equal(bgToolPlusThinking.liveStream?.stepIndex, 2);

  // Once that PLANNER_RESPONSE finishes and the turn waits on the background RUN_COMMAND, Tool time resumes
  const waitingOnBgTool = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_RUNNING', metadata: { startedAt: '2026-11-28T05:32:20Z', toolCall: true } },
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_DONE',
          metadata: { createdAt: '2026-11-28T05:32:33Z', viewableAt: '2026-11-28T05:32:41Z', finishedGeneratingAt: '2026-11-28T05:32:53Z' },
          plannerResponse: { thinking: 'Done thinking', response: 'Waiting for command' },
        },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(waitingOnBgTool.liveTiming.activeToolStartedAt, '2026-11-28T05:32:20.000Z');
  assert.equal(waitingOnBgTool.liveTiming.activeModelStartedAt, null);
  assert.equal(waitingOnBgTool.liveStream, null);

  // 5. Running daemon from a previous user turn does not hijack a brand new user turn before PLANNER_RESPONSE appears
  const prevTurnDaemon = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_RUNNING', metadata: { startedAt: '2026-11-28T04:00:00Z', toolCall: true } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-11-28T04:00:05Z', finishedGeneratingAt: '2026-11-28T04:00:10Z' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(prevTurnDaemon.liveTiming.activeToolStartedAt, null);
  assert.equal(prevTurnDaemon.liveTiming.activeModelStartedAt, null);
});

test('sub-250ms tool bursts never absorb TTFT and short-tool-window spikes are quarantined from outputTps and tpsHistory', () => {
  const data = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_IDLE',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata: { createdAt: '2026-11-29T17:46:28Z', viewableAt: '2026-11-29T17:46:39Z', finishedGeneratingAt: '2026-11-29T17:46:47Z' }, plannerResponse: { toolCalls: [{}] } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata: { createdAt: '2026-11-29T17:46:51Z', viewableAt: '2026-11-29T17:47:05.427Z', finishedGeneratingAt: '2026-11-29T17:47:05.658Z' }, plannerResponse: { toolCalls: [{}] } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata: { createdAt: '2026-11-29T17:48:50Z', viewableAt: '2026-11-29T17:49:02.573Z', finishedGeneratingAt: '2026-11-29T17:49:02.837Z' }, plannerResponse: { toolCalls: [{}] } },
      ],
      generatorMetadata: [
        // Normal sustained 8s request: 800 tokens / 8s = 100 tok/s
        { stepIndices: [1], chatModel: { usage: { responseId: 'r-normal', inputTokens: '1000', outputTokens: '800', responseOutputTokens: '100', thinkingOutputTokens: '700' }, streamingDuration: '8s', timeToFirstToken: '11s' } },
        // Sub-250ms burst (0.231s) after 14.25s TTFT: must NOT become 193 / 14.48 = 13.3 tok/s
        { stepIndices: [2], chatModel: { usage: { responseId: 'r-sub250', inputTokens: '1000', outputTokens: '193', responseOutputTokens: '103', thinkingOutputTokens: '90' }, streamingDuration: '0.231s', timeToFirstToken: '14.25s' } },
        // Short tool-window burst (0.264s) after 11.64s TTFT: must NOT become 261 / 0.264 = 989 tok/s
        { stepIndices: [3], chatModel: { usage: { responseId: 'r-burst', inputTokens: '1000', outputTokens: '261', responseOutputTokens: '107', thinkingOutputTokens: '154' }, streamingDuration: '0.264s', timeToFirstToken: '11.64s' } },
      ],
    },
  });
  assert.equal(data.outputTps, 100);
  assert.equal(data.latestOutputTps, 100);
  assert.deepEqual(data.tpsHistory, [{ tps: 100, duration: 8 }]);
  assert.equal(data.latestTtftSeconds, 12.573);
});

test('waitingFirstToken, firstTokenSeconds, and latestTtftSeconds track live first-token wait and arrival', () => {
  // 1. Brand-new user turn before PLANNER_RESPONSE exists
  const afterInput = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [{ type: 'CORTEX_STEP_TYPE_USER_INPUT' }, { type: 'CORTEX_STEP_TYPE_EPHEMERAL_MESSAGE' }],
      generatorMetadata: [],
    },
  });
  assert.equal(afterInput.liveTiming.waitingFirstToken, true);
  assert.equal(afterInput.liveTiming.firstTokenWaitStartedAt, null);
  assert.equal(afterInput.liveTiming.waitingRequestKey, 'req-after:0');

  // 2. PLANNER_RESPONSE created (GENERATING), waiting for first token — preserves same waitingRequestKey
  const waitingPlanner = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_EPHEMERAL_MESSAGE' },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_GENERATING', metadata: { createdAt: '2026-11-30T10:00:01.000Z' }, plannerResponse: {} },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(waitingPlanner.liveTiming.waitingFirstToken, true);
  assert.equal(waitingPlanner.liveTiming.firstTokenWaitStartedAt, '2026-11-30T10:00:01.000Z');
  assert.equal(waitingPlanner.liveTiming.waitingRequestKey, 'req-after:0');
  assert.equal(waitingPlanner.liveStream?.hasFirstToken, false);
  assert.equal(waitingPlanner.liveStream?.firstTokenSeconds, null);

  // 3. First token arrives (viewableAt + thinking/response bytes)
  const landedFirstToken = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_EPHEMERAL_MESSAGE' },
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_GENERATING',
          metadata: { createdAt: '2026-11-30T10:00:01.000Z', viewableAt: '2026-11-30T10:00:03.350Z' },
          plannerResponse: { thinking: 'First thinking chunk', response: '' },
        },
      ],
      generatorMetadata: [],
    },
  });
  assert.equal(landedFirstToken.liveTiming.waitingFirstToken, false);
  assert.equal(landedFirstToken.liveStream?.hasFirstToken, true);
  assert.equal(landedFirstToken.liveStream?.firstTokenSeconds, 2.35);

  // 4. Tool finishes, waiting for next PLANNER_RESPONSE
  const postToolWait = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-11-30T10:00:01Z', viewableAt: '2026-11-30T10:00:03Z', finishedGeneratingAt: '2026-11-30T10:00:05Z' }, plannerResponse: { toolCalls: [{}] } },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-11-30T10:00:05Z', completedAt: '2026-11-30T10:00:09.500Z', toolCall: true } },
      ],
      generatorMetadata: [
        { stepIndices: [1], chatModel: { usage: { responseId: 'r1', inputTokens: '100', outputTokens: '50', responseOutputTokens: '50' }, streamingDuration: '2s', timeToFirstToken: '2s' } },
      ],
    },
  });
  assert.equal(postToolWait.liveTiming.waitingFirstToken, true);
  assert.equal(postToolWait.liveTiming.firstTokenWaitStartedAt, '2026-11-30T10:00:09.500Z');
  assert.equal(postToolWait.liveTiming.waitingRequestKey, 'req-after:2');
  assert.equal(postToolWait.latestTtftSeconds, 2);

  // 5. In-flight streaming step TTFT, missing/0s/retry-truncated chatModel.timeToFirstToken, and 30-request windowing
  // are all counted into Avg TTFT (ttftSeconds) immediately
  const streamingLongTtft = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        // Completed step where chatModel reported '0s' (protobuf default) while step actually waited 40s
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata: { createdAt: '2026-11-30T10:00:00Z', viewableAt: '2026-11-30T10:00:40Z', finishedGeneratingAt: '2026-11-30T10:00:45Z' }, plannerResponse: { response: 'done' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        // Completed step where retryInfos attempt 2 reported '2s' while total step wait was 50s
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', metadata: { createdAt: '2026-11-30T10:01:00Z', viewableAt: '2026-11-30T10:01:50Z', finishedGeneratingAt: '2026-11-30T10:01:55Z' }, plannerResponse: { response: 'done2' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        // Currently streaming step (not yet in generatorMetadata!) whose first token arrived after 60s
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_GENERATING', metadata: { createdAt: '2026-11-30T10:02:00Z', viewableAt: '2026-11-30T10:03:00Z' }, plannerResponse: { thinking: 'streaming...', response: '' } },
      ],
      generatorMetadata: [
        { stepIndices: [1], chatModel: { usage: { responseId: 'g1', inputTokens: '100', outputTokens: '50', responseOutputTokens: '50' }, streamingDuration: '5s', timeToFirstToken: '0s' } },
        { stepIndices: [3], chatModel: { usage: { responseId: 'g2', inputTokens: '100', outputTokens: '50', responseOutputTokens: '50' }, streamingDuration: '5s', timeToFirstToken: '2s' } },
      ],
    },
  });
  assert.equal(streamingLongTtft.ttftSeconds, (40 + 50 + 60) / 3);
  assert.equal(streamingLongTtft.latestTtftSeconds, 60);
});

test('computes end-to-end working TPS, non-overlapping phases, retry stalls, and live stages with compaction parity', () => {
  const full = {
    status: 'CASCADE_RUN_STATUS_RUNNING',
    lastUserInputTime: '2026-12-01T12:10:00Z',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-01T12:00:00Z' } },
        // Attempt 1 failed after 20s retry stall; then planner waited 5s, thought post-TTFT 5s, generated text 5s -> 15s + 20s = 35s
        { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: '2026-12-01T12:00:20Z' } },
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_DONE',
          metadata: { createdAt: '2026-12-01T12:00:20Z', viewableAt: '2026-12-01T12:00:25Z', finishedGeneratingAt: '2026-12-01T12:00:35Z' },
          plannerResponse: { thinkingDuration: '10s', response: 'hi', toolCalls: [{}] },
        },
        // Two parallel read_file tools overlapping 12:00:35..12:00:39 and 12:00:36..12:00:39 -> union 4s
        { type: 'CORTEX_STEP_TYPE_VIEW_FILE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-01T12:00:35Z', completedAt: '2026-12-01T12:00:39Z', toolCall: { name: 'read_file' } } },
        { type: 'CORTEX_STEP_TYPE_VIEW_FILE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-01T12:00:36Z', completedAt: '2026-12-01T12:00:39Z', toolCall: { name: 'read_file' } } },
        { type: 'CORTEX_STEP_TYPE_CODE_ACTION', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-01T12:00:39Z', completedAt: '2026-12-01T12:00:44Z', toolCall: { name: 'edit_file' } } },
        { type: 'CORTEX_STEP_TYPE_CHECKPOINT', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-01T12:00:44Z', completedAt: '2026-12-01T12:00:46Z' }, checkpoint: { checkpointIndex: 1 } },
        // Second turn waiting after trailing errors (simulated hang without PLANNER_RESPONSE yet!)
        { type: 'CORTEX_STEP_TYPE_USER_INPUT' },
        { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: '2026-12-01T12:10:00Z' } },
        { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: '2026-12-01T12:20:00Z' } },
      ],
      generatorMetadata: [
        {
          stepIndices: [2],
          chatModel: {
            modelDisplayName: 'Gemini 4 Carbon',
            streamingDuration: '10s',
            timeToFirstToken: '5s',
            usage: { inputTokens: '100', cacheReadTokens: '200', outputTokens: '1000', responseOutputTokens: '600', thinkingOutputTokens: '400', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'wrk-1' },
          },
        },
      ],
    },
  };
  // Total turn 1: 20s retry + 5s wait + 5s thinking + 5s output + 4s read (union!) + 5s edit + 2s compacting = 46s
  // Turn 2 active retry: 600s settled between ERR1 (12:10) and ERR2 (12:20) -> total workingSeconds = 646s!
  const m = trajectoryMetrics(full);
  assert.equal(m.outputTps, 100);
  assert.equal(m.workingSeconds, 646);
  assert.equal(Math.round(m.workingTps * 100) / 100, Math.round((1000 / 646) * 100) / 100);
  assert.equal(m.liveTiming.waitingFirstToken, true);
  assert.equal(m.liveActivity.stage, 'retry');
  assert.equal(m.liveActivity.retryAttempts, 2);
  assert.equal(m.liveActivity.startedAt, '2026-12-01T12:20:00.000Z');
  const byId = Object.fromEntries(m.workBreakdown.phases.map(p => [p.id, p]));
  assert.equal(byId.retry.seconds, 620);
  assert.equal(byId.retry.count, 3);
  assert.equal(byId.wait.seconds, 5);
  assert.equal(byId.thinking.seconds, 5);
  assert.equal(byId.output.seconds, 5);
  assert.equal(byId.read.seconds, 4);
  assert.equal(byId.read.count, 2);
  assert.equal(byId.edit.seconds, 5);
  assert.equal(byId.compacting.seconds, 2);
  assert.equal(m.workingHistory[0].tps, Math.round((1000 / 46) * 100) / 100);
  assert.equal(m.workingHistory[1].tps, 0);

  // Verify compacted historical steps produce identical metrics (Turn 1)
  const settledOnly = {
    status: 'CASCADE_RUN_STATUS_IDLE',
    trajectory: { steps: full.trajectory.steps.slice(0, 7), generatorMetadata: full.trajectory.generatorMetadata },
  };
  const compacted = {
    ...settledOnly,
    trajectory: { ...settledOnly.trajectory, steps: settledOnly.trajectory.steps.map(compactHistoricalStep) },
  };
  assert.deepEqual(trajectoryMetrics(compacted), trajectoryMetrics(settledOnly));
});

test('traces live /compact retries from logs, weaves settled CHECKPOINT logs, and surfaces previousFailure + tool names', () => {
  const liveCompact = {
    status: 'CASCADE_RUN_STATUS_RUNNING',
    lastUserInputTime: '2026-12-01T14:03:58Z',
    logRetries: [
      { at: '2026-12-01T14:13:59.761Z', attempt: 1, kind: 'stream-timeout', detail: '10m0s' },
    ],
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-01T14:03:58Z' } },
        { type: 'CORTEX_STEP_TYPE_SYSTEM_MESSAGE', compact: true },
      ],
      generatorMetadata: [],
    },
  };
  const mLive = trajectoryMetrics(liveCompact);
  assert.equal(mLive.liveActivity.stage, 'retry');
  assert.equal(mLive.liveActivity.subStage, 'compacting');
  assert.equal(mLive.liveActivity.tool, '/compact');
  assert.equal(mLive.liveActivity.retryAttempts, 1);
  assert.equal(mLive.liveActivity.errKind, 'stream-timeout');
  assert.equal(mLive.liveActivity.errDetail, '10m0s');
  assert.equal(mLive.recentTrace.some(it => it.kind === 'error' && it.source === 'log' && it.errKind === 'stream-timeout'), true);
  assert.equal(mLive.recentTrace.some(it => it.kind === 'compact' && it.tool === '/compact'), true);

  const settledCompact = {
    status: 'CASCADE_RUN_STATUS_IDLE',
    lastUserInputTime: '2026-12-01T14:03:58Z',
    logRetries: [
      { at: '2026-12-01T14:13:59.761Z', attempt: 1, kind: 'stream-timeout', detail: '10m0s' },
    ],
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-01T14:03:58Z' } },
        { type: 'CORTEX_STEP_TYPE_SYSTEM_MESSAGE', compact: true },
        { type: 'CORTEX_STEP_TYPE_CHECKPOINT', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-01T14:03:59Z', completedAt: '2026-12-01T14:21:56Z' } },
      ],
      generatorMetadata: [],
    },
  };
  const mDone = trajectoryMetrics(settledCompact);
  assert.equal(mDone.workBreakdown.phases.find(p => p.id === 'compacting').seconds, 1077);
  assert.equal(mDone.recentTrace.some(it => it.kind === 'error' && it.source === 'log' && it.errKind === 'stream-timeout'), true);
  assert.equal(mDone.recentTrace.at(-1).kind, 'compact');
  assert.equal(mDone.recentTrace.at(-1).status, 'done');

  // Even if host status is still settling briefly after a standalone /compact checkpoint completes, never enter TTFT wait
  const mSettlingCompact = trajectoryMetrics({ ...settledCompact, status: 'CASCADE_RUN_STATUS_RUNNING' });
  assert.equal(mSettlingCompact.liveTiming.waitingFirstToken, false);

  const afterFailure = {
    status: 'CASCADE_RUN_STATUS_RUNNING',
    lastUserInputTime: '2026-12-01T14:25:00Z',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-01T14:20:00Z' } },
        { type: 'CORTEX_STEP_TYPE_ERROR_MESSAGE', metadata: { createdAt: '2026-12-01T14:21:00Z' }, error: { kind: 'conn-closed', detail: 'wsasend' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-01T14:25:00Z' } },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_RUNNING', metadata: { startedAt: '2026-12-01T14:25:02Z', toolCall: { name: 'run_command' } } },
      ],
      generatorMetadata: [],
    },
  };
  const mAfter = trajectoryMetrics(afterFailure);
  assert.deepEqual(mAfter.previousFailure, { count: 1, kind: 'conn-closed', detail: 'wsasend', lastAt: '2026-12-01T14:21:00.000Z' });
  assert.equal(mAfter.liveActivity.stage, 'cmd');
  assert.equal(mAfter.liveActivity.tool, 'run_command');
  assert.equal(mAfter.recentTrace[0].tool, 'run_command');
});

test('pre-viewable thinking, buffered tool payloads, and PENDING tool steps never masquerade as TTFT wait', () => {
  const m = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    lastUserInputTime: '2026-12-01T16:00:00Z',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-01T16:00:00Z' } },
        // 1) Gemini thinking starts near createdAt while viewableAt arrives after 42.95s, followed by 4.08s output (td=42.98s)
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_DONE',
          metadata: { createdAt: '2026-12-01T16:00:00Z', viewableAt: '2026-12-01T16:00:42.950Z', finishedGeneratingAt: '2026-12-01T16:00:47.030Z' },
          plannerResponse: { thinkingDuration: '42.980s', thinking: 't', response: 'r' },
        },
        // 2) Buffered large tool payload (3202 tok) where viewableAt lagged 30s until 0.07s before finish
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_DONE',
          metadata: { createdAt: '2026-12-01T16:00:48Z', viewableAt: '2026-12-01T16:01:18Z', finishedGeneratingAt: '2026-12-01T16:01:18.070Z' },
          plannerResponse: { toolCalls: [{}] },
        },
        // 3) Settled response for baseline normal TTFT (~2s)
        {
          type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE',
          status: 'CORTEX_STEP_STATUS_DONE',
          metadata: { createdAt: '2026-12-01T16:01:19Z', viewableAt: '2026-12-01T16:01:21Z', finishedGeneratingAt: '2026-12-01T16:01:25Z' },
          plannerResponse: { response: 'normal ok' },
        },
        // 4) PENDING queued tool without startedAt must be active tool, NOT waitingFirstToken
        {
          type: 'CORTEX_STEP_TYPE_GENERIC',
          status: 'CORTEX_STEP_STATUS_PENDING',
          metadata: { createdAt: '2026-12-01T16:01:25.100Z', viewableAt: '2026-12-01T16:01:25.200Z', toolCall: { name: 'read_file' } },
        },
      ],
      generatorMetadata: [
        { stepIndices: [1], chatModel: { timeToFirstToken: '42.950s', streamingDuration: '4.080s', usage: { inputTokens: '100', outputTokens: '737', thinkingOutputTokens: '361', responseOutputTokens: '376', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'g-think' } } },
        { stepIndices: [2], chatModel: { timeToFirstToken: '30s', streamingDuration: '0.070s', usage: { inputTokens: '100', outputTokens: '3202', responseOutputTokens: '3202', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'g-buf' } } },
        { stepIndices: [3], chatModel: { timeToFirstToken: '2s', streamingDuration: '4s', usage: { inputTokens: '100', outputTokens: '400', responseOutputTokens: '400', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'g-norm' } } },
      ],
    },
  });
  const byId = Object.fromEntries(m.workBreakdown.phases.map(p => [p.id, p]));
  assert.ok(byId.thinking.seconds >= 42.9, `Pre-viewable thinking must be credited to thinking, got ${byId.thinking?.seconds}`);
  assert.ok(byId.wait.seconds <= 6, `Wait must not absorb 43s thinking or 30s buffered tool generation, got ${byId.wait?.seconds}`);
  assert.ok(m.outputTps < 40, `outputTps must include pre-viewable thinking span instead of dividing by 4.08s: got ${m.outputTps}`);
  assert.equal(m.liveTiming.waitingFirstToken, false, 'PENDING tool must not trigger waitingFirstToken');
  assert.equal(m.liveActivity.stage, 'read');
  assert.equal(m.liveActivity.tool, 'read_file');
  assert.equal(m.liveActivity.turnRequests, 3);
  assert.equal(m.liveActivity.turnToolCount, 1);
  assert.equal(m.recentTrace[0].thinkingSec, 43);
  assert.equal(m.recentTrace[0].thinkingTokens, 361);
  assert.equal(m.recentTrace[0].responseTokens, 376);
});

test('recalculates TPS independently per model/thinking effort, preserves internal responseModel IDs, and merges returning models', () => {
  const m = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_IDLE',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-09T01:00:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-09T01:00:00Z', viewableAt: '2026-12-09T01:00:02Z', finishedGeneratingAt: '2026-12-09T01:00:10Z' }, plannerResponse: { response: 'a' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-09T01:01:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-09T01:01:00Z', viewableAt: '2026-12-09T01:01:01Z', finishedGeneratingAt: '2026-12-09T01:01:05Z' }, plannerResponse: { response: 'b' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-09T01:02:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-09T01:02:00Z', viewableAt: '2026-12-09T01:02:04Z', finishedGeneratingAt: '2026-12-09T01:02:10Z' }, plannerResponse: { response: 'c' } },
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-09T01:03:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-09T01:03:00Z', viewableAt: '2026-12-09T01:03:01Z', finishedGeneratingAt: '2026-12-09T01:03:05Z' }, plannerResponse: { response: 'd' } },
      ],
      generatorMetadata: [
        // Turn 1: Carbon (Medium), 10s total, 400 out -> 40 tok/s, TTFT 2s
        { stepIndices: [1], chatModel: { model: 'MODEL_PLACEHOLDER_M437', modelDisplayName: 'Gemini 4 Carbon (Medium)', responseModel: 'gemini-4-carbon', timeToFirstToken: '2s', streamingDuration: '8s', usage: { inputTokens: '100', outputTokens: '400', responseOutputTokens: '400', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'm1' } } },
        // Turn 2: Carbon (High), 5s total, 500 out -> 100 tok/s, TTFT 1s
        { stepIndices: [3], chatModel: { model: 'MODEL_PLACEHOLDER_M427', modelDisplayName: 'Gemini 4 Carbon (High)', responseModel: 'gemini-4-carbon', timeToFirstToken: '1s', streamingDuration: '4s', usage: { inputTokens: '100', outputTokens: '500', responseOutputTokens: '500', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'm2' } } },
        // Turn 3: Neon (XHigh), 10s total, 200 out -> 20 tok/s, TTFT 4s, internal id gemini-4-neon-r
        { stepIndices: [5], chatModel: { model: 'MODEL_PLACEHOLDER_M535', modelDisplayName: 'Gemini 4 Neon (XHigh)', responseModel: 'gemini-4-neon-r', timeToFirstToken: '4s', streamingDuration: '6s', usage: { inputTokens: '100', outputTokens: '200', responseOutputTokens: '200', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'm3' } } },
        // Turn 4: Back to Carbon (High), 5s total, 300 out -> cumulative Carbon (High) = 800 / 10s = 80 tok/s, TTFT 1s
        { stepIndices: [7], chatModel: { model: 'MODEL_PLACEHOLDER_M427', modelDisplayName: 'Gemini 4 Carbon (High)', responseModel: 'gemini-4-carbon', timeToFirstToken: '1s', streamingDuration: '4s', usage: { inputTokens: '100', outputTokens: '300', responseOutputTokens: '300', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'm4' } } },
      ],
    },
  });
  assert.equal(m.model, 'Gemini 4 Carbon (High)');
  assert.equal(m.modelId, 'gemini-4-carbon');
  assert.equal(m.modelTps.length, 3);
  assert.equal(m.modelTps[0].active, true);
  assert.equal(m.modelTps[0].model, 'Gemini 4 Carbon (High)');
  assert.equal(m.modelTps[0].requests, 2);
  assert.equal(Math.round(m.workingTps), 80);
  assert.equal(m.ttftSeconds, 1);
  // Session-wide workingSeconds keeps all 4 turns (10 + 5 + 10 + 5 = 30s)
  assert.equal(m.workingSeconds, 30);
  assert.equal(m.activeModelWorkingSeconds, 10);
  assert.equal(m.activeModelOutputTokens, 800);
  const neon = m.modelTps.find(x => x.modelId === 'gemini-4-neon-r');
  assert.ok(neon);
  assert.equal(Math.round(neon.workingTps), 20);
  assert.equal(neon.ttftSeconds, 4);
  const med = m.modelTps.find(x => x.model === 'Gemini 4 Carbon (Medium)');
  assert.ok(med);
  assert.equal(Math.round(med.workingTps), 40);
  assert.equal(med.ttftSeconds, 2);
});

test('never leaks MODEL_PLACEHOLDER_Mxxx or empty failed-attempt stubs into modelId or modelTps', () => {
  const m = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_IDLE',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-09T02:00:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-09T02:00:00Z', viewableAt: '2026-12-09T02:00:02Z', finishedGeneratingAt: '2026-12-09T02:00:10Z' }, plannerResponse: { response: 'ok' } },
      ],
      generatorMetadata: [
        { stepIndices: [1], chatModel: { model: 'MODEL_PLACEHOLDER_M535', modelDisplayName: 'Gemini 4 Neon (XHigh)', responseModel: 'gemini-4-neon-r', timeToFirstToken: '2s', streamingDuration: '8s', usage: { inputTokens: '100', outputTokens: '400', responseOutputTokens: '400', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'ok-1' } } },
        // Empty failed attempt on the same model missing responseModel
        { chatModel: { model: 'MODEL_PLACEHOLDER_M535', modelDisplayName: 'Gemini 4 Neon (XHigh)', timeToFirstToken: '0s', streamingDuration: '0s', usage: { model: 'MODEL_PLACEHOLDER_M535', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI' } } },
        // Internal empty stub with only placeholder enum
        { chatModel: { model: 'MODEL_PLACEHOLDER_M318', timeToFirstToken: '0s', streamingDuration: '0s', usage: { model: 'MODEL_PLACEHOLDER_M318', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI' } } },
      ],
    },
  });
  assert.equal(m.model, 'Gemini 4 Neon (XHigh)');
  assert.equal(m.modelId, 'gemini-4-neon-r');
  assert.equal(m.modelTps.length, 1);
  assert.equal(m.modelTps[0].modelId, 'gemini-4-neon-r');
  assert.equal(m.modelTps.some(x => /MODEL_PLACEHOLDER/i.test(String(x.modelId || x.model))), false);
});

test('excludes ask_question and schedule idle-wait tools from toolSeconds, workingSeconds, and live TPS ticking', () => {
  const active = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_RUNNING',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-19T01:00:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-19T01:00:00Z', viewableAt: '2026-12-19T01:00:02Z', finishedGeneratingAt: '2026-12-19T01:00:06Z' }, plannerResponse: { toolCalls: [{}] } },
        { type: 'CORTEX_STEP_TYPE_TOOL', status: 'CORTEX_STEP_STATUS_RUNNING', metadata: { startedAt: '2026-12-19T01:00:06Z', toolCall: { name: 'ask_question' } } },
      ],
      generatorMetadata: [
        { stepIndices: [1], chatModel: { modelDisplayName: 'Gemini Helium (High)', responseModel: 'gemini-4-helium', timeToFirstToken: '2s', streamingDuration: '4s', usage: { inputTokens: '100', outputTokens: '800', responseOutputTokens: '800', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'iq-1' } } },
      ],
    },
  });
  assert.equal(active.liveTiming.waitingUser, true);
  assert.equal(active.liveTiming.waitingFirstToken, false);
  assert.equal(active.liveTiming.activeToolStartedAt, null);
  assert.equal(active.liveTiming.liveWorkingSince, null);
  assert.equal(active.liveActivity, null);
  assert.equal(active.outputTps, 200);

  const settled = trajectoryMetrics({
    status: 'CASCADE_RUN_STATUS_IDLE',
    trajectory: {
      steps: [
        { type: 'CORTEX_STEP_TYPE_USER_INPUT', metadata: { createdAt: '2026-12-19T01:00:00Z' } },
        { type: 'CORTEX_STEP_TYPE_PLANNER_RESPONSE', status: 'CORTEX_STEP_STATUS_DONE', metadata: { createdAt: '2026-12-19T01:00:00Z', viewableAt: '2026-12-19T01:00:02Z', finishedGeneratingAt: '2026-12-19T01:00:06Z' }, plannerResponse: { toolCalls: [{}] } },
        { type: 'CORTEX_STEP_TYPE_TOOL', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-19T01:00:06Z', completedAt: '2026-12-19T01:04:06Z', toolCall: { name: 'ask_question' } } },
        { type: 'CORTEX_STEP_TYPE_TOOL', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-19T01:04:06Z', completedAt: '2026-12-19T01:08:06Z', toolCall: { name: 'schedule' } } },
        { type: 'CORTEX_STEP_TYPE_RUN_COMMAND', status: 'CORTEX_STEP_STATUS_DONE', metadata: { startedAt: '2026-12-19T01:08:06Z', completedAt: '2026-12-19T01:08:10Z', toolCall: { name: 'run_command' } } },
      ],
      generatorMetadata: [
        { stepIndices: [1], chatModel: { modelDisplayName: 'Gemini Helium (High)', responseModel: 'gemini-4-helium', timeToFirstToken: '2s', streamingDuration: '4s', usage: { inputTokens: '100', outputTokens: '800', responseOutputTokens: '800', apiProvider: 'API_PROVIDER_GOOGLE_GEMINI', responseId: 'iq-2' } } },
      ],
    },
  });
  assert.equal(settled.toolSeconds, 4);
  assert.equal(settled.workingSeconds, 10);
  assert.equal(settled.outputTps, 200);
});
