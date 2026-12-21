(function () {
  "use strict";
  var android = window.DayframeAndroid;
  var byId = function (id) { return document.getElementById(id); };
  var nextRequest = 0;
  var state = {};
  var identity = "";
  var minute = 60000;

  function configured() {
    return !!(android && android.routingKeyConfigured());
  }
  function inWindow(now) {
    var days = now.getDay();
    var time = now.getHours() * 60 + now.getMinutes();
    return days >= 1 && days <= 5 && time >= 360 && time < 570;
  }
  function coordinateText(place) {
    return place.latitude.toFixed(6) + "," + place.longitude.toFixed(6);
  }
  function parseCoordinates(text) {
    var match = /^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/.exec((text || "").trim());
    if (!match) return null;
    var latitude = Number(match[1]);
    var longitude = Number(match[2]);
    return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ?
      { latitude: latitude, longitude: longitude } : null;
  }
  function errorMessage(error) {
    if (error.status === 401 || error.status === 403) return "Check key and Routing API access";
    if (error.status === 429) return "TomTom quota reached";
    return error.message === "Work address not found" ? "Set work coordinates in Settings" : "Traffic unavailable";
  }
  function refresh(settings, request, now, manual, onChange) {
    var home = settings.address;
    if (settings.demo || !settings.showTransit || !configured() || !home ||
        !Number.isFinite(home.latitude) || !Number.isFinite(home.longitude)) return;
    var newIdentity = JSON.stringify([home.latitude, home.longitude, settings.work, settings.driveCoordinates]);
    if (identity !== newIdentity) {
      state = {};
      nextRequest = 0;
      identity = newIdentity;
    }
    if ((!manual && !inWindow(now) && (state.routes || state.error)) || state.pending || (+now < nextRequest && (!manual || +now < nextRequest - 90000))) return;
    nextRequest = +now + 2 * minute;
    var previous = state;
    var attempt = { pending: true, routes: previous.routes, at: previous.at };
    state = attempt;
    var place = parseCoordinates(settings.driveCoordinates);
    var destination = place ? Promise.resolve(place) : window.dayframeCommutes.workLocation(settings, request);
    destination.then(function (end) {
      return request("drive", { start: coordinateText(home), end: coordinateText(end) });
    }).then(function (response) {
      var routes = (response.routes || []).map(function (route) {
        var summary = route.summary || {};
        return {
          km: Number.isFinite(summary.lengthInMeters) && summary.lengthInMeters >= 0 ?
            Math.round(summary.lengthInMeters / 100) / 10 : null,
          time: Number.isFinite(summary.travelTimeInSeconds) && summary.travelTimeInSeconds >= 0 ?
            Math.ceil(summary.travelTimeInSeconds / 60) : null,
          delay: Number.isFinite(summary.trafficDelayInSeconds) && summary.trafficDelayInSeconds >= 0 ?
            Math.round(summary.trafficDelayInSeconds / 60) : null
        };
      }).filter(function (route) { return route.time !== null; }).slice(0, 2);
      if (!routes.length) throw new Error("No road routes found");
      if (state === attempt) { state = { routes: routes, at: Date.now() }; onChange(); }
    }).catch(function (error) {
      if (state === attempt) {
        state = { routes: previous.routes, at: previous.at, error: errorMessage(error) };
        onChange();
      }
    });
  }

  function render(settings, now) {
    var board = byId("drive-board");
    board.hidden = !settings.showTransit;
    if (board.hidden) return;
    var sample = settings.demo;
    var routes = sample ? [{ time: 44, delay: 9, km: 24.7 }, { time: 47, delay: 10, km: 26.1 }] : state.routes;
    var suffix = sample ? "Example" : state.at ?
      (+now - state.at > 5 * minute ? "Last check " : "As of ") + new Date(state.at).toTimeString().slice(0, 5) : "";
    var data = byId("drive-options");
    var message = !sample && state.error ? state.error : "";
    if (!routes && !message) message = !configured() ? "Add a TomTom key in Settings" : !settings.address ? "Save your home address" :
      state.pending || inWindow(now) ? "Checking traffic…" : "Mon–Fri 06:00–09:30 · tap Refresh";
    var key = JSON.stringify([routes, message, suffix]);
    if (board.displayKey === key) return;
    board.displayKey = key;
    byId("drive-as-of").textContent = suffix;
    byId("drive-status").textContent = message;
    data.textContent = "";
    (routes || []).forEach(function (route, index) {
      var row = document.createElement("li");
      var label = document.createElement("span");
      label.textContent = index ? "Alt" : "Main";
      var reading = document.createElement("strong");
      reading.textContent = route.time + " min";
      var delay = document.createElement("span");
      delay.className = route.delay > 0 ? "route-delay" : "";
      delay.textContent = route.delay > 0 ? " · +" + route.delay + "m" : "";
      delay.title = route.delay > 0 ? route.delay + " minutes of traffic delay" : "";
      var distance = document.createElement("span");
      distance.textContent = route.km === null ? "" : " · " + route.km + " km";
      row.appendChild(label);
      row.appendChild(reading);
      row.appendChild(distance);
      row.appendChild(delay);
      data.appendChild(row);
    });
  }
  function showKeyStatus(message) {
    byId("routing-key-status").textContent = message || (configured() ? "Key saved on this tablet." : "No key imported.");
    byId("remove-routing-key").hidden = !configured();
  }
  byId("routing-key-controls").hidden = !android;
  byId("import-routing-key").onclick = function () { if (android) android.importRoutingKey(); };
  byId("remove-routing-key").onclick = function () { if (android) android.removeRoutingKey(); };
  window.dayframeDrive = {
    refresh: refresh, render: render, showKeyStatus: showKeyStatus, parseCoordinates: parseCoordinates,
    briefing: function (settings, now) {
      if (!settings.showTransit || !configured() || !state.routes || +now - state.at > 5 * minute) return "";
      var delay = state.routes[0].delay;
      return delay >= 5 ? "Traffic adds " + delay + " minutes to the drive to work." : "";
    },
    reset: function () { state = {}; identity = ""; nextRequest = 0; }
  };
}());
