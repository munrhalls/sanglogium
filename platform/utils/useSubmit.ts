import { useRef, useState, type FormEvent } from "react";

const NOT_DONE = "This did not go through. Check your connection and that you are still signed in, then try again.";

// One form, one try at a time. What was typed stays when a try fails.
// work returns what to tell the person, or null when it is done. If it throws, the person reads NOT_DONE instead of losing the page.
export function useSubmit(work: (form: FormData) => Promise<string | null>, { clearWhenDone = false } = {}) {
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);
  const busy = useRef(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy.current) return;
    busy.current = true;
    const form = event.currentTarget;
    setPending(true);
    setError(null);
    setDone(false);
    let problem: string | null;
    try {
      problem = await work(new FormData(form));
    } catch {
      problem = NOT_DONE;
    }
    if (problem === null && clearWhenDone) form.reset();
    setError(problem);
    setDone(problem === null);
    setPending(false);
    busy.current = false;
  }

  return { error, done, pending, onSubmit };
}
