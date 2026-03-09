/**
 * Creates a debounced version of a function that delays execution
 * until after `delay` ms have passed since the last invocation.
 * @param {Function} fn - Function to debounce
 * @param {number} delay - Delay in milliseconds
 * @returns {{ invoke: Function, cancel: Function }}
 */
function createDebouncer(fn, delay) {
  let timerId = null;

  function invoke(...args) {
    cancel();
    timerId = setTimeout(() => {
      timerId = null;
      fn(...args);
    }, delay);
  }

  function cancel() {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
  }

  return { invoke, cancel };
}

/**
 * Creates a throttled version of a function that ensures minimum
 * `interval` ms between executions.
 * @param {Function} fn - Function to throttle
 * @param {number} interval - Minimum interval in milliseconds
 * @returns {Function}
 */
function createThrottler(fn, interval) {
  let lastCall = 0;

  return function (...args) {
    const now = Date.now();
    if (now - lastCall >= interval) {
      lastCall = now;
      fn(...args);
    }
  };
}
