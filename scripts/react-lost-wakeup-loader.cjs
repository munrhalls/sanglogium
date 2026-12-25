// Two faults of React 19.2, the copy inside Next 15.5, that React later fixed; Next 16 carries that React. This loader
// writes React's own fixes into the browser bundle, in builds (webpack) and in `next dev` (Turbopack). When Next brings
// another React the build stops here: check that both fixes are in it, then delete this file and its two entries in
// next.config.ts.
const FIXES = [
  {
    // pingSuspendedRoot: a wake-up that comes while React is rendering was forgotten, so a page change could stay hidden
    // after its answer had arrived, until something else re-rendered.
    faulty: /&&\s+prepareFreshStack\(root, 0\)\s+: \(workInProgressRootPingedLanes \|= pingedLanes\)/,
    fixed:
      "? prepareFreshStack(root, 0) : (workInProgressRootPingedLanes |= pingedLanes) : (workInProgressRootPingedLanes |= pingedLanes)",
  },
  {
    // replaySuspendedUnitOfWork: when a script file came late, React repeated the step on an element without stepping back
    // to it, took its own page for a wrong one (error #418), threw it away and drew it again: scroll and typed text lost.
    faulty: /(resetHooksOnUnwind\((next|unitOfWork)\);)(\s+default:\s+unwindInterruptedWork\()/,
    fixed:
      "$1 $2 === hydrationParentFiber && (popToNextHostParent($2), isHydrating ? null != $2.stateNode && (nextHydratableInstance = $2.stateNode) : (isHydrating = !0));$3",
  },
];

module.exports = function reactLostWakeupLoader(source) {
  return FIXES.reduce((code, { faulty, fixed }) => {
    if (!faulty.test(code)) {
      throw new Error("scripts/react-lost-wakeup-loader.cjs: this React is not the one the loader mends. Read the note at its top.");
    }
    return code.replace(faulty, fixed);
  }, source);
};
