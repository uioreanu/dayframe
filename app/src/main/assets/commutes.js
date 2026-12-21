(function () {
  "use strict";
  var byId = function (id) { return document.getElementById(id); };
  var minute = 60000;
  var defaults = {
    showCommutes: true,
    school: "[private address removed]

    work: "[private workplace removed], Dornach, Aschheim",
    walkBoarding: "[private stop removed]", walkLines: "[route removed]", [route removed]Boarding: "[private stop removed]",
    [route removed]Boarding: "[private stop removed]"
  };
  var accessModes = [
    { key: "walk", icon: "🚶", label: "Walk", line: "[route removed]", boarding: "walkBoarding", minutes: "walkMinutes", speed: 4.5 },
    { key: "[route removed]", icon: "🚲", label: "Bike", line: "[route removed]", boarding: "[route removed]Boarding", minutes: "[route removed]Minutes", speed: 15 },
    { key: "[route removed]", icon: "🚲", label: "Bike", line: "[route removed]", boarding: "[route removed]Boarding", minutes: "[route removed]Minutes", speed: 15 }
  ];
  var destinations = [
    { key: "school", icon: "🎓", label: "School", name: "[private destination removed]" },
    { key: "work", icon: "💼", label: "Work", name: "[private employer removed]" }
  ];
  var settingsFields = {
    "school-destination": "school", "work-destination": "work",
    "school-name": "schoolName", "work-name": "workName",
    "walk-boarding": "walkBoarding", "[route removed]-boarding": "[route removed]Boarding", "[route removed]-boarding": "[route removed]Boarding", "walk-lines": "walkLines",
    "walk-minutes": "walkMinutes", "[route removed]-minutes": "[route removed]Minutes", "[route removed]-minutes": "[route removed]Minutes"
  };
  var locations = {};
  var departuresByStop = {};
  var board = {};
  var fingerprint = "";
  var nextTransit = 0;
  var revision = 0;
  var selected = null;

  function option(settings, key) { return settings[key] === undefined ? defaults[key] : settings[key]; }
  function coordinates(place) {
    return place && Number.isFinite(place.latitude) && Number.isFinite(place.longitude);
  }
  function normal(value) { return String(value || "").trim().toLowerCase(); }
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
  function active(settings) {
    return settings.showTransit && option(settings, "showCommutes") && (settings.demo || coordinates(settings.address));
  }
  function lookup(query, isStation, request) {
    var key = (isStation ? "station:" : "place:") + normal(query);
    if (locations[key]) return locations[key];
    locations[key] = request("stops", { query: query }).then(function (results) {
      if (!Array.isArray(results)) throw new Error("Location service unavailable");
      var matches = results.filter(function (place) {
        return coordinates(place) && (isStation ? Boolean(place.globalId) : place.type === "ADDRESS" || place.type === "POI");
      });
      if (!matches.length) throw new Error("Location not found");
      if (isStation) {
        return matches.filter(function (place) { return normal(place.name) === normal(query); })[0] || matches[0];
      }
      var number = String(query).match(/(?:^|\s)(\d+[a-z]?)(?:,|\s|$)/i);
      var exact = number && matches.filter(function (place) {
        return String(place.houseNumber || "").toLowerCase() === number[1].toLowerCase() ||
          (" " + normal(place.name) + " ").indexOf(" " + number[1].toLowerCase() + " ") !== -1;
      })[0];
      return exact || matches[0];
    }).then(null, function (error) {
      delete locations[key];
      throw error;
    });
    return locations[key];
  }
  function accessTime(home, station, mode, configured) {
    if (Number(configured) >= 1 && Number(configured) <= 90) return { minutes: Number(configured), estimated: false };
    var north = (station.latitude - home.latitude) * 111.2;
    var east = (station.longitude - home.longitude) * 111.2 * Math.cos(home.latitude * Math.PI / 180);
    var distance = Math.sqrt(north * north + east * east);
    return { minutes: Math.max(2, Math.ceil(distance * 1.3 * 60 / mode.speed)), estimated: true };
  }
  function timestamp(value) {
    if (typeof value === "number") return value < 10000000000 ? value * 1000 : value;
    if (typeof value !== "string" || !value) return null;
    if (/^\d+$/.test(value)) return timestamp(Number(value));
    var parsed = Date.parse(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  function timeFor(stop, side) {
    var planned = timestamp(side === "arrival" ? stop.plannedArrival || stop.plannedDeparture : stop.plannedDeparture);
    var realtime = timestamp(side === "arrival" ? stop.realtimeArrival || stop.realtimeDeparture : stop.realtimeDeparture);
    var field = side + "DelayInMinutes";
    var delay = stop[field] != null && isFinite(Number(stop[field])) ? Number(stop[field]) : null;
    if (realtime && planned && delay === null) delay = Math.round((realtime - planned) / minute);
    return { time: realtime || (planned ? planned + (delay || 0) * minute : null), delay: delay, planned: planned };
  }
  function routePlan(value) {
    var parts = Array.isArray(value.parts) ? value.parts : [];
    var numbered = parts.filter(function (part) {
      var line = part.line || {};
      var label = typeof line === "string" ? line : line.label || line.name;
      return label && /\d/.test(label);
    });
    var legs = numbered.map(function (part) {
      var label = typeof part.line === "string" ? part.line : part.line.label || part.line.name;
      var from = part.from || {};
      var to = part.to || {};
      var departure = timeFor(from, "departure");
      var arrival = timeFor(to, "arrival");
      var realtime = part.realtime === false || from.realtime === false ? null : departure.delay;
      var destination = part.line && part.line.destination;
      return { line: String(label).replace(/\s+/g, ""), from: from.name || "", to: to.name || "",
        stopId: from.globalId || from.stationGlobalId, planned: departure.planned,
        direction: typeof destination === "string" ? destination : destination && destination.name,
        depart: departure.time, arrive: arrival.time, delay: realtime,
        cancelled: !!(part.cancelled || from.cancelled || to.cancelled) };
    });
    var final = parts.length ? timeFor(parts[parts.length - 1].to || {}, "arrival").time : null;
    return { legs: legs, arrive: final || (legs.length ? legs[legs.length - 1].arrive : null), cancelled: !!value.cancelled };
  }
  function includesLines(legs, expected) {
    var index = 0;
    legs.forEach(function (leg) {
      if (leg.line === expected[index]) index += 1;
    });
    return index === expected.length;
  }
  function usesDefaultDestination(settings, destination) {
    return normal(option(settings, destination.key)) === normal(defaults[destination.key]);
  }
  function expectedLines(destination, mode, settings) {
    if (settings && !usesDefaultDestination(settings, destination)) return [mode.line];
    if (mode.key === "[route removed]") return [mode.line];
    if (destination.key === "work") return mode.key === "walk" ? ["[route removed]", "[route removed]"] : ["[route removed]", "[route removed]", "[route removed]"];
    return mode.key === "walk" ? ["[route removed]", "[route removed]"] : ["[route removed]"];
  }
  function busLines(settings) {
    var lines = option(settings, "walkLines").split(/[\s,;/]+/).filter(Boolean);
    return lines.length ? lines.map(function (line) { return line.toUpperCase(); }) : [defaults.walkLines];
  }
  function routeLabel(settings, destination, mode) {
    if (mode.key === "walk") return mode.icon + " " + option(settings, mode.boarding) + " · " + busLines(settings).join("/");
    return mode.icon + " " + option(settings, mode.boarding) + " · " + expectedLines(destination, mode, settings).join(" → ");
  }
  function departureBoard(stopId, request, now) {
    var entry = departuresByStop[stopId];
    if (!entry || now >= entry.expires) {
      entry = { expires: now + minute, response: request("departures", { globalId: stopId, limit: 32 }) };
      departuresByStop[stopId] = entry;
    }
    return entry.response;
  }
  function nextBoarding(start, lines, request, ready, now, direction) {
    return departureBoard(start.globalId, request, now).then(function (rows) {
      var departures = (Array.isArray(rows) ? rows : []).filter(function (row) {
        return !row.cancelled && lines.indexOf(String(row.label || row.line).replace(/\s+/g, "").toUpperCase()) >= 0 &&
          (!direction || normal(row.destination) === normal(direction));
      }).map(function (row) {
        var planned = timestamp(row.plannedDepartureTime);
        var expected = row.realtime ? timestamp(row.realtimeDepartureTime) : null;
        var delay = row.realtime && row.delayInMinutes != null ? Number(row.delayInMinutes) : null;
        if (!Number.isFinite(delay)) delay = expected && planned ? Math.round((expected - planned) / minute) : null;
        return { line: String(row.label || row.line).replace(/\s+/g, ""), from: start.name, to: row.destination || "", delay: delay,
          depart: expected || (planned ? planned + (delay || 0) * minute : null) };
      }).filter(function (leg) {
        return leg.depart && leg.depart >= ready - 30000;
      }).sort(function (a, b) { return a.depart - b.depart; });
      return departures[0] || null;
    }).catch(function () { return null; });
  }
  function boardingOnly(start, mode, access, request, ready, now, reason, lines) {
    return nextBoarding(start, lines, request, ready, now).then(function (first) {
      return first ? { legs: [first], access: access, boarding: start.name, boardingOnly: true, reason: reason } :
        { message: reason, access: access, boarding: start.name };
    });
  }
  function fillFirstLegDelay(plan, start, request, now) {
    var leg = plan.legs[0];
    if (leg.delay !== null || leg.cancelled || plan.cancelled ||
        !leg.planned || leg.planned < now - minute || leg.planned > now + 60 * minute) return Promise.resolve(plan);
    var stopId = leg.stopId || (normal(leg.from) === normal(start.name) ? start.globalId : "");
    if (!stopId) return Promise.resolve(plan);
    return departureBoard(stopId, request, now).then(function (rows) {
      var matching = (Array.isArray(rows) ? rows : []).filter(function (row) {
        var departure = timestamp(row.plannedDepartureTime);
        return (row.realtime || row.cancelled) && departure && Math.abs(departure - leg.planned) <= 15000 &&
          String(row.label || row.line).replace(/\s+/g, "") === leg.line &&
          (!leg.direction || normal(row.destination) === normal(leg.direction));
      });
      if (matching.length !== 1) return plan;
      var match = matching[0];
      if (match.cancelled) leg.cancelled = true;
      else if (match.delayInMinutes != null && isFinite(Number(match.delayInMinutes))) leg.delay = Number(match.delayInMinutes);
      else if (match.realtimeDepartureTime) {
        var expected = timestamp(match.realtimeDepartureTime);
        if (expected) leg.delay = Math.round((expected - leg.planned) / minute);
      }
      if (leg.delay !== null) {
        leg.depart = timestamp(match.realtimeDepartureTime) || leg.planned + leg.delay * minute;
        plan.boardDelayOnly = true;
      }
      return plan;
    }).catch(function () { return plan; });
  }
  function destinationLookup(settings, destination, request) {
    var address = option(settings, destination.key);
    if (destination.key !== "work" || normal(address) !== normal(defaults.work)) {
      return lookup(address, false, request);
    }
    return lookup("[private workplace removed], Aschheim", false, request).catch(function () {
      return lookup("[private workplace removed], Dornach", false, request);
    }).catch(function () {
      return lookup("[private workplace removed], Dornach", true, request);
    });
  }
  function transit(settings, destination, mode, request, now) {
    var required = expectedLines(destination, mode, settings);
    var lines = mode.key === "walk" ? busLines(settings) : [mode.line];
    var place = destinationLookup(settings, destination, request).catch(function () { return null; });
    var station = lookup(option(settings, mode.boarding), true, request);
    var viaName = "";
    if (usesDefaultDestination(settings, destination)) {
      if (mode.key === "walk" && lines.length === 1 && lines[0] === "[route removed]") viaName = "[private stop removed]";
      else if (destination.key === "work" && mode.key === "[route removed]") viaName = "[private route removed]";
    }
    var via = viaName ? lookup(viaName, true, request).catch(function () { return null; }) : Promise.resolve(null);
    return Promise.all([place, station, via]).then(function (resolved) {
      var end = resolved[0];
      var start = resolved[1];
      var transfer = resolved[2];
      var access = accessTime(settings.address, start, mode, option(settings, mode.minutes));
      var ready = now + (access.minutes + 2) * minute;
      function fallback(reason) { return boardingOnly(start, mode, access, request, ready, now, reason, lines); }
      if (!end) return fallback("Destination not found");
      var params = { originStationGlobalId: start.globalId, routingMode: "FAST",
        routingDateTime: new Date(ready).toISOString(), routingDateTimeIsArrival: "false" };
      if (end.globalId) params.destinationStationGlobalId = end.globalId;
      else {
        params.destinationLatitude = end.latitude;
        params.destinationLongitude = end.longitude;
      }
      function find(parameters) {
        return request("routes", parameters).then(function (values) {
          if (!Array.isArray(values)) throw new Error("MVG connection service unavailable");
          return values.map(routePlan).filter(function (plan) {
            return plan.legs[0] && lines.indexOf(plan.legs[0].line.toUpperCase()) >= 0 && plan.legs[0].depart >= ready - 30000;
          });
        });
      }
      var journeys = transfer && transfer.globalId !== end.globalId ?
        find(Object.assign({ viaStationGlobalId: transfer.globalId }, params)).catch(function () { return []; })
          .then(function (plans) { return plans.length ? plans : find(params); }) : find(params);
      return journeys.then(function (candidates) {
        candidates.sort(function (a, b) {
          function quality(plan) {
            return (plan.cancelled || plan.legs.some(function (leg) { return leg.cancelled; }) ? 4 : 0) +
              (includesLines(plan.legs, required) ? 0 : 1);
          }
          return quality(a) - quality(b) || (a.arrive || Infinity) - (b.arrive || Infinity);
        });
        if (!candidates.length) return fallback("No matching connection");
        var best = candidates[0];
        best.access = access;
        best.boarding = start.name;
        best.destinationStop = end.globalId ? end.name : "";
        best.alternative = !includesLines(best.legs, required);
        if (!usesDefaultDestination(settings, destination)) best.alternative = best.legs.length > 1;
        best.duration = best.arrive > best.legs[0].depart ? best.arrive - best.legs[0].depart : null;
        return fillFirstLegDelay(best, start, request, now).then(function (plan) {
          if (mode.key === "[route removed]") return plan;
          var first = plan.legs[0];
          return nextBoarding(start, [first.line.toUpperCase()], request, ready, now, first.direction).then(function (next) {
            if (next && next.depart < first.depart - minute) plan.earlierBoarding = next;
            return plan;
          });
        });
      }).catch(function () { return fallback("Journey lookup unavailable"); });
    });
  }
  function refresh(settings, request, now, force, onChange) {
    if (!active(settings) || settings.demo) return;
    var key = JSON.stringify([settings.address, option(settings, "school"), option(settings, "work"), busLines(settings),
      accessModes.map(function (mode) { return [option(settings, mode.boarding), option(settings, mode.minutes)]; })]);
    if (fingerprint !== key) {
      fingerprint = key;
      board = {};
      nextTransit = 0;
      revision += 1;
    }
    var generation = revision;
    function load(id, fetcher) {
      if (board[id] && board[id].pending) return;
      var previous = board[id] || {};
      board[id] = Object.assign({}, previous, { pending: true });
      fetcher().then(function (value) {
        if (revision !== generation) return;
        board[id] = { value: value, at: Date.now() };
        onChange();
      }, function () {
        if (revision !== generation) return;
        board[id] = { value: previous.value, at: previous.at, failed: true };
        onChange();
      });
    }
    if (force || now >= nextTransit) {
      nextTransit = now + 2 * minute;
      destinations.forEach(function (destination) {
        accessModes.forEach(function (mode) {
          load(destination.key + "-" + mode.key, function () { return transit(settings, destination, mode, request, now); });
        });
      });
    }
  }
  function sample(destination, mode, now) {
    var expected = expectedLines(destination, mode);
    var offset = { [route removed]: 13, [route removed]: 17, walk: 10 }[mode.key];
    var legs = expected.map(function (line, index) {
      return { line: line, from: index ? "Transfer stop" : defaults[mode.boarding], to: index ? destination.name : "Next stop",
        depart: now + (offset + 14 * index) * minute, delay: line === "[route removed]" ? 6 : line === "[route removed]" ? 3 : line === "[route removed]" ? 0 : null };
    });
    var duration = destination.key === "work" ? (mode.key === "[route removed]" ? 39 : mode.key === "[route removed]" ? 40 : 52) :
      (mode.key === "[route removed]" ? 19 : mode.key === "[route removed]" ? 21 : 30);
    return { legs: legs, arrive: now + (offset + duration) * minute,
      boarding: defaults[mode.boarding], access: { minutes: 8, estimated: true } };
  }
  function data(id, now) {
    var entry = board[id];
    if (!entry || !entry.value || now - entry.at > 10 * minute) return null;
    return Object.assign({}, entry.value, { cached: !!entry.failed || now - entry.at > 3 * minute });
  }
  function warning(leg) { return leg.cancelled ? leg.line + " cancelled" : leg.delay > 0 ? leg.line + " +" + leg.delay + " min" : ""; }
  function datedTime(value, now) {
    var date = new Date(value);
    return (date.toDateString() === new Date(now).toDateString() ? "" :
      date.toLocaleDateString("en-GB", { weekday: "short" }) + " ") + formatTime(value);
  }
  function journeyDisplay(plan, now) {
    if (plan.message) return { text: plan.message, alert: "" };
    if (plan.cancelled) return { text: "", alert: "Cancelled" };
    var first = plan.legs[0];
    var earlier = plan.earlierBoarding && plan.earlierBoarding.depart >= now - 30000 ? plan.earlierBoarding : null;
    var leg = earlier || first;
    if (leg.depart < now - 30000) return { text: "Connection departed", alert: "" };
    var nextOnly = earlier || plan.boardingOnly;
    var text = (nextOnly ? "Next " : "Board ") + datedTime(leg.depart, now);
    var duration = plan.duration || (plan.arrive > first.depart ? plan.arrive - first.depart : 0);
    var minutes = Math.round(duration / minute);
    var delayLeg = (nextOnly ? [leg] : plan.legs).filter(function (part) { return warning(part); })[0];
    var alert = delayLeg ? (delayLeg.cancelled ? "Cancelled" :
      (delayLeg === leg ? "" : "↳ " + delayLeg.line + " ") + "+" + delayLeg.delay + "m") : "";
    var ride = !nextOnly && !plan.legs.some(function (part) { return part.cancelled; }) && minutes > 0 ? minutes + " min" : "";
    return { text: text, alert: alert, ride: ride, cached: plan.cached };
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
  function row(group, id, label, result, details, preferred) {
    var button = element("button", "", "route-row");
    button.id = "commute-" + id;
    if (preferred) button.classList.add("route-pick");
    button.type = "button";
    button.appendChild(element("strong", label));
    var reading = element("span", "", "route-result");
    reading.appendChild(element("span", preferred && result.countdown ? result.countdown : result.text, "route-board"));
    var delay = element("span", result.alert, "route-delay-cell" + (result.alert ? " route-delay" : ""));
    if (result.alert.indexOf("↳ ") === 0) delay.title = "Delay on a later transfer";
    reading.appendChild(delay);
    reading.appendChild(element("span", result.ride, "route-duration"));
    if (result.cached) reading.title = "Cached route";
    button.appendChild(reading);
    var message = [result.text, result.alert, result.ride, result.cached ? "Cached route" : ""].filter(Boolean).join(" · ");
    var model = { id: id, title: label, message: message, details: details };
    button.onclick = function () {
      selected = model;
      detail(model);
      byId("route-overlay").hidden = false;
      byId("close-route").focus();
    };
    if (selected && selected.id === id) { selected = model; detail(model); }
    group.appendChild(button);
    return button;
  }
  function isUsable(plan, now) {
    return plan && !plan.cached && !plan.message && !plan.cancelled && !plan.boardingOnly &&
      plan.legs.length && !plan.legs.some(function (leg) { return leg.cancelled; }) &&
      plan.access && plan.legs[0].depart >= now + (plan.access.minutes + 2) * minute &&
      plan.arrive > plan.legs[0].depart;
  }
  function render(settings, now) {
    var root = byId("commute-routes");
    var show = active(settings);
    root.hidden = !show;
    byId("station-board").hidden = show;
    if (!show) return false;
    byId("stop-name").textContent = settings.demo ? "Example" : "From home";
    var signature = JSON.stringify([Math.floor(now / minute), settings.demo, settings.school, settings.work, settings.schoolName, settings.workName,
      settings.walkBoarding, settings.[route removed]Boarding, settings.[route removed]Boarding, settings.walkLines, settings.layout, board]);
    if (root.routeSignature === signature) return true;
    root.routeSignature = signature;
    root.textContent = "";
    destinations.slice().reverse().forEach(function (destination) {
      var group = element("section", "", "route-group");
      var address = option(settings, destination.key);
      var name = settings[destination.key + "Name"] || (usesDefaultDestination(settings, destination) ? destination.name : address);
      group.appendChild(element("h3", destination.icon + " " + name));
      var options = accessModes.map(function (mode) {
        var id = destination.key + "-" + mode.key;
        return { mode: mode, id: id, plan: settings.demo ? sample(destination, mode, now) : data(id, now) };
      });
      var ranked = options.filter(function (option) { return isUsable(option.plan, now); })
        .sort(function (a, b) { return a.plan.arrive - b.plan.arrive || a.plan.legs[0].depart - b.plan.legs[0].depart; });
      var winner = ranked[0];
      var runnerUp = ranked[1];
      if (winner && runnerUp) {
        var saved = Math.round((runnerUp.plan.arrive - winner.plan.arrive) / minute);
        if (saved > 0) {
          var winLine = winner.plan.legs[0].line;
          var otherLine = runnerUp.plan.legs[0].line;
          var compared = winLine === otherLine ? "Fastest option" : winLine + " vs " + otherLine;
          group.appendChild(element("p", compared + " · " + saved + " min sooner", "route-comparison"));
        }
      }
      var numbersOnly = settings.layout === "numbers";
      var display = numbersOnly && winner ? [winner].concat(options.filter(function (option) { return option !== winner; })) : options;
      display.forEach(function (entry) {
        var mode = entry.mode;
        var id = entry.id;
        var plan = entry.plan;
        var result = plan ? journeyDisplay(plan, now) : { text: transitUnavailable(id), alert: "" };
        // Countdown and trip duration always describe the ranked journey's first leg.
        if (entry === winner) {
          result = journeyDisplay(Object.assign({}, plan, { earlierBoarding: null }), now);
          if (numbersOnly) {
            var firstLeg = plan.legs[0];
            result.countdown = "Board in " + Math.ceil((firstLeg.depart - now) / minute) + "m";
            if (!Number.isFinite(firstLeg.delay)) result.countdown += " sched.";
          }
        }
        var details = [];
        if (plan && plan.earlierBoarding) {
          var earlier = plan.earlierBoarding;
          details.push("Earlier " + earlier.line + " at " + datedTime(earlier.depart, now) + " toward " +
            (earlier.to || "destination unlisted") + ". Onward connection unconfirmed.");
        }
        if (plan && result.ride) details.push(result.ride + " from boarding to the destination, including transfers.");
        if (plan && plan.access) details.push(mode.label + " " + (plan.access.estimated ? "about " : "") + plan.access.minutes +
          " min to " + plan.boarding + ", plus 2 min to board.");
        if (plan && plan.legs) plan.legs.forEach(function (leg) {
          var status = warning(leg) || (leg.delay === null ? "Schedule only" : leg.delay < 0 ? "Early" : "On time");
          details.push(leg.line + " · " + leg.from + " → " + leg.to +
            (leg.depart ? " · " + formatTime(leg.depart) : "") + " · " + status);
        });
        if (plan && plan.destinationStop) details.push("Arrival is for " + plan.destinationStop + " stop; allow time to walk to the office.");
        if (plan && plan.boardDelayOnly) details.push("The live board confirmed boarding only. Arrival is from the journey planner.");
        if (plan && plan.alternative) details.push("MVG returned a different transfer sequence after the first boarding.");
        if (plan && plan.boardingOnly) details.push(plan.reason + ". This departure alone does not confirm a connection to the destination.");
        var label = plan && plan.legs && plan.legs.length ? mode.icon + " " + plan.boarding + " · " +
          plan.legs.map(function (leg) { return leg.line; }).join(" → ") : routeLabel(settings, destination, mode);
        row(group, id, label, result, details, entry === winner);
      });
      root.appendChild(group);
    });
    return true;
  }
  byId("close-route").onclick = close;
  window.dayframeCommutes = {
    active: active, refresh: refresh, render: render, close: close,
    workLocation: function (settings, request) {
      var work = option(settings, "work");
      var guess = normal(work) === normal(defaults.work) ? "[private workplace removed], Aschheim" : work;
      return lookup(guess, false, request).catch(function () {
        if (guess === work) throw new Error("Work address not found");
        return lookup("[private workplace removed], Dornach", false, request).catch(function () {
          throw new Error("Work address not found");
        });
      });
    },
    cancellation: function (settings, now) {
      if (!active(settings) || settings.demo) return "";
      var cancelled = "";
      Object.keys(board).some(function (key) {
        var plan = data(key, now);
        if (!plan || plan.cached || !plan.legs || !plan.legs.length || plan.legs[0].depart < now) return false;
        var leg = plan.legs.filter(function (part) { return part.cancelled; })[0];
        if (!plan.cancelled && !leg) return false;
        cancelled = leg ? leg.line + " cancelled" : plan.legs[0].line + " connection cancelled";
        return true;
      });
      return cancelled;
    },
    briefing: function (settings, now) {
      if (!active(settings)) return "";
      var delays = {};
      Object.keys(board).forEach(function (key) {
        var plan = data(key, now);
        if (!plan || plan.cached) return;
        (plan.legs || []).forEach(function (leg) {
          if (leg.depart >= now && leg.delay > (delays[leg.line] || 0)) delays[leg.line] = leg.delay;
        });
      });
      var lines = Object.keys(delays).sort(function (a, b) { return delays[b] - delays[a]; });
      return lines.length ? "A " + lines[0] + " on your routes is " + delays[lines[0]] + " minutes late." : "";
    },
    openSettings: function (settings) {
      byId("show-commutes").checked = option(settings, "showCommutes");
      Object.keys(settingsFields).forEach(function (id) {
        var value = option(settings, settingsFields[id]);
        byId(id).value = value == null ? "" : value;
      });
    },
    saveSettings: function (settings) {
      var previousWork = normal(option(settings, "work"));
      settings.showCommutes = byId("show-commutes").checked;
      Object.keys(settingsFields).forEach(function (id) {
        var key = settingsFields[id];
        var value = byId(id).value.trim();
        settings[key] = value || defaults[key] || "";
      });
      return previousWork !== normal(settings.work);
    }
  };
}());
