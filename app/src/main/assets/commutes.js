(function () {
  "use strict";
  var byId = function (id) { return document.getElementById(id); };
  var minute = 60000;
  var defaults = {
    walkBoarding: "[private stop removed]", [route removed]Boarding: "[private stop removed]", [route removed]Boarding: "[private stop removed]"
  };
  var accessModes = [
    { key: "walk", icon: "🚶", label: "Walk", line: "[route removed]", boarding: "walkBoarding", minutes: "walkMinutes", speed: 4.5 },
    { key: "[route removed]", icon: "🚲", label: "Bike", line: "[route removed]", boarding: "[route removed]Boarding", minutes: "[route removed]Minutes", speed: 15 },
    { key: "[route removed]", icon: "🚲", label: "Bike", line: "[route removed]", boarding: "[route removed]Boarding", minutes: "[route removed]Minutes", speed: 15 }
  ];
  var destinations = [
    { key: "school", icon: "🎓", label: "School", name: "Example school" },
    { key: "work", icon: "💼", label: "Work", name: "Example workplace" }
  ];
  var selected = null;
  function formatTime(value) {
    var time = new Date(value);
    return ("0" + time.getHours()).slice(-2) + ":" + ("0" + time.getMinutes()).slice(-2);
  }
  function element(tag, text, className) {
    var item = document.createElement(tag);
    if (text) item.textContent = text;
    if (className) item.className = className;
    return item;
  }
  function expectedLines(destination, mode) {
    if (mode.key === "[route removed]") return ["[route removed]"];
    if (destination.key === "work") return mode.key === "walk" ? ["[route removed]", "[route removed]"] : ["[route removed]", "[route removed]", "[route removed]"];
    return mode.key === "walk" ? ["[route removed]", "[route removed]"] : ["[route removed]"];
  }
  function routeLabel(destination, mode) {
    return mode.icon + " " + defaults[mode.boarding] + " · " + expectedLines(destination, mode).join(" → ");
  }
  function sample(destination, mode, now) {
    var expected = expectedLines(destination, mode);
    var legs = expected.map(function (line, index) {
      return { line: line, from: index ? "Transfer stop" : defaults[mode.boarding], to: index ? destination.name : "Next stop",
        depart: now + (10 + 14 * index) * minute, delay: line === "[route removed]" ? 6 : line === "[route removed]" ? 3 : line === "[route removed]" ? 0 : null };
    });
    return { legs: legs, arrive: now + (destination.key === "work" ? 52 : 28) * minute,
      boarding: defaults[mode.boarding], access: { minutes: 8, estimated: true } };
  }
  function warning(leg) { return leg.cancelled ? leg.line + " cancelled" : leg.delay > 0 ? leg.line + " +" + leg.delay + " min" : ""; }
  function datedTime(value, now) {
    var date = new Date(value);
    return (date.toDateString() === new Date(now).toDateString() ? "" :
      date.toLocaleDateString("en-GB", { weekday: "short" }) + " ") + formatTime(value);
  }
  function journeyText(plan, now) {
    if (plan.message) return plan.message;
    if (plan.cancelled) return "Cancelled";
    if (plan.legs[0].depart < now - 30000) return "Connection departed";
    var alerts = plan.legs.map(warning).filter(Boolean);
    var known = plan.legs.filter(function (leg) { return Number.isFinite(leg.delay); }).length;
    var status = alerts.length ? alerts.slice(0, 2).join(" · ") : !known ? "Scheduled" :
      known === plan.legs.length ? "0 min late" : "Some times scheduled";
    var time = plan.arrive || plan.legs[0].depart;
    var suffix = (plan.boardingOnly ? "Board " : plan.arrive ? (plan.boardDelayOnly ? "Sched arr " : "Arr ") : "Dep ") + datedTime(time, now);
    return (plan.cached ? "Cached · " : "") + status + " · " + suffix + (plan.boardingOnly ? " only" : "");
  }
  function transitUnavailable(id) { return board[id] && board[id].failed ? "Stop lookup unavailable" : "Checking MVG…"; }
  function detail(selection) {
    byId("route-title").textContent = selection.title;
    byId("route-summary").textContent = selection.message;
    var list = byId("route-legs");
    list.textContent = "";
    selection.details.forEach(function (line) { list.appendChild(element("li", line)); });
  }
  function close() {
    if (!selected) return false;
    var trigger = byId("commute-" + selected.id);
    selected = null;
    byId("route-overlay").hidden = true;
    if (trigger) trigger.focus();
    return true;
  }
  function row(group, id, label, result, alert, details) {
    var button = element("button", "", "route-row");
    button.id = "commute-" + id;
    button.type = "button";
    button.appendChild(element("strong", label));
    button.appendChild(element("span", result, "route-result" + (alert ? " route-delay" : "")));
    var model = { id: id, title: label, message: result, details: details };
    button.onclick = function () {
      selected = model;
      detail(model);
      byId("route-overlay").hidden = false;
      byId("close-route").focus();
    };
    if (selected && selected.id === id) { selected = model; detail(model); }
    group.appendChild(button);
  }
  function render(settings, now) {
    var root = byId("commute-routes");
    var show = settings.showTransit && settings.showCommutes !== false;
    root.hidden = !show;
    byId("station-board").hidden = show;
    if (!show) return false;
    byId("stop-name").textContent = "Example";
    var displayMinute = Math.floor(now / minute);
    if (root.displayMinute === displayMinute) return true;
    root.displayMinute = displayMinute;
    root.textContent = "";
    destinations.slice().reverse().forEach(function (destination) {
      var group = element("section", "", "route-group");
      var name = destination.name;
      group.appendChild(element("h3", destination.icon + " " + name));
      accessModes.forEach(function (mode) {
        var id = destination.key + "-" + mode.key;
        var plan = sample(destination, mode, now);
        var details = [mode.label + " about " + plan.access.minutes + " min to " +
          plan.boarding + ", plus 2 min to board."];
        plan.legs.forEach(function (leg) {
          var status = warning(leg) || (leg.delay === null ? "Schedule only" : "On time");
          details.push(leg.line + " · " + leg.from + " → " + leg.to +
            " · " + formatTime(leg.depart) + " · " + status);
        });
        row(group, id, routeLabel(destination, mode), journeyText(plan, now),
          plan.legs.some(warning), details);
      });
      root.appendChild(group);
    });
    return true;
  }
  byId("close-route").onclick = close;
  window.dayframeCommutes = { render: render, close: close };
}());
