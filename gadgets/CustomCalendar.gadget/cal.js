/* Gregorian calendar — date helpers for the Gregorian calendar gadget.
   English names/numbers (LTR). */
(function (w) {
  "use strict";

  var MN = ["January", "February", "March", "April", "May", "June",
            "July", "August", "September", "October", "November", "December"];

  /* getDay(): 0=Sunday … 6=Saturday */
  var WDF = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  var WDS = ["S", "M", "T", "W", "T", "F", "S"];

  /* week start: 0=Saturday, 1=Sunday, 2=Monday */
  var START = [6, 0, 1];

  function num(n) { return "" + n; }

  function monthLen(y, m) { return new Date(y, m, 0).getDate(); }

  /* the 7 weekday indices in display order */
  function weekOrder(ws) {
    var s = START[ws % 3], out = [];
    for (var i = 0; i < 7; i++) out.push((s + i) % 7);
    return out;
  }

  /* column of a day inside the grid (0 = leftmost) */
  function colOf(y, m, d, ws) {
    var g = new Date(y, m - 1, d).getDay();
    return (g - START[ws % 3] + 7) % 7;
  }

  function today() {
    var d = new Date();
    return { y: d.getFullYear(), m: d.getMonth() + 1, d: d.getDate(), wd: d.getDay() };
  }

  w.Cal = {
    MN: MN, WDF: WDF, WDS: WDS, START: START,
    num: num, monthLen: monthLen, weekOrder: weekOrder, colOf: colOf, today: today
  };
})(window);
