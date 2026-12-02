// One server runs every game on the site, so an error in one table's timer (a robot's turn, a turn clock)
// must never take the whole site down. safely() wraps a callback: an error is logged and reported (index.js
// files it as a bug report for the owner's dashboard) instead of crashing the process.

// Until the web server installs its reporter (unit tests load the engines on their own), errors are thrown
// on as before, so a test still fails loudly.
let reporter = null;

// index.js decides what happens to errors (log + bug report).
function onError(fn) {
  reporter = fn;
}

function report(label, err) {
  if (!reporter) throw err;
  try {
    reporter(label, err);
  } catch (e) {
    console.error('Error while reporting an error:', e);
  }
}

function safely(label, fn) {
  return (...args) => {
    try {
      return fn(...args);
    } catch (err) {
      report(label, err);
      return undefined;
    }
  };
}

module.exports = { safely, report, onError };
