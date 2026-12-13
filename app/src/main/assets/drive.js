(function () {
  "use strict";
  var board = document.getElementById("drive-board");
  var data = document.getElementById("drive-options");
  var routes = [{ time: 44, delay: 9 }, { time: 47, delay: 10 }, { time: 54, delay: 12 }];
  document.getElementById("drive-as-of").textContent = "Example";
    routes.forEach(function (route, index) {
      var row = document.createElement("li");
      var label = document.createElement("span");
      label.textContent = index ? "Alt " + index : "Suggested";
      var reading = document.createElement("strong");
      reading.textContent = route.time + " min";
      var delay = document.createElement("span");
      delay.className = route.delay > 0 ? "route-delay" : "";
      delay.textContent = route.delay === null ? "Delay unknown" : "+" + route.delay + " min";
      row.appendChild(label);
      row.appendChild(reading);
      row.appendChild(delay);
      data.appendChild(row);
    });
  window.dayframeDrive = {
    render: function (showTransit) { board.hidden = !showTransit; }
  };
}());
