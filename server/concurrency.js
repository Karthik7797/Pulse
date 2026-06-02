export async function runPool(items, worker, { concurrency = 5, signal } = {}) {
  const results = new Array(items.length);
  let nextIndex = 0;
  let active = 0;
  let resolveAll;
  let rejected = false;
  const done = new Promise((resolve) => (resolveAll = resolve));

  const launch = () => {
    if (rejected) return;
    if (signal?.aborted) {
      if (active === 0) resolveAll(results);
      return;
    }
    while (active < concurrency && nextIndex < items.length) {
      const i = nextIndex++;
      active += 1;
      Promise.resolve()
        .then(() => worker(items[i], i, signal))
        .then(
          (value) => {
            results[i] = { ok: true, value };
          },
          (err) => {
            results[i] = { ok: false, error: err };
          },
        )
        .finally(() => {
          active -= 1;
          if (nextIndex >= items.length && active === 0) resolveAll(results);
          else launch();
        });
    }
    if (items.length === 0) resolveAll(results);
  };

  launch();
  return done;
}
