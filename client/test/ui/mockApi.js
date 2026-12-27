// Controllable stand-in for client/src/api.js
const calls = [];
const handlers = {};
const rec = (name) => async (...args) => { calls.push({ name, args }); const h = handlers[name]; if (!h) throw new Error(`no mock for ${name}`); return h(...args); };
export const api = { subjects: rec("subjects"), ask: rec("ask"), events: rec("events"), addEvents: rec("addEvents"), proposePlan: rec("proposePlan") };
export const __calls = calls;
export const __handlers = handlers;
