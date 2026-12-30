// A page change could stay hidden after its answer had arrived. React 19.2, the copy inside Next 15.5, forgets a wake-up
// that comes while it is rendering (pingSuspendedRoot), so the finished page waits until something else re-renders.
// React later fixed it with the line below; Next 16 carries that React. This loader writes the same line into the browser
// bundle, in builds (webpack) and in `next dev` (Turbopack). When Next brings another React the build stops here:
// check that its pingSuspendedRoot has the line, then delete this file and its two entries in next.config.ts.
const FORGETS = /&&\s+prepareFreshStack\(root, 0\)\s+: \(workInProgressRootPingedLanes \|= pingedLanes\)/;
const REMEMBERS =
  "? prepareFreshStack(root, 0) : (workInProgressRootPingedLanes |= pingedLanes) : (workInProgressRootPingedLanes |= pingedLanes)";

module.exports = function reactLostWakeupLoader(source) {
  if (!FORGETS.test(source)) {
    throw new Error("scripts/react-lost-wakeup-loader.cjs: this React is not the one the loader mends. Read the note at its top.");
  }
  return source.replace(FORGETS, REMEMBERS);
};
