// Next's after(), stood in for the sign-in code only: the work goes on by itself while the answer goes back,
// as after() does inside a request. The shop's own code logs any failure.
const running = new Set()

export function after(task) {
  const work = (typeof task === 'function' ? Promise.resolve().then(task) : Promise.resolve(task)).catch(() => {})
  running.add(work)
  work.then(() => running.delete(work))
}

// Waits for the work the shop goes on with after its answers, such as sending an email.
export async function afterDone() {
  while (running.size) await Promise.all(running)
}
