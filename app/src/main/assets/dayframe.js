(function () {
  "use strict";
  var android = window.DayframeAndroid;
  var preview = window.DAYFRAME_PREVIEW === true;
  var byId = function (id) { return document.getElementById(id); };
  var minute = 60000;
  var defaultPlace = { name: "Munich", latitude: 48.10, longitude: 11.53 };
  var settings = read("settings") || {
    theme: "auto", place: defaultPlace, 
    showTransit: true, showAgenda: true, awake: true, brightness: 25, demo: preview
  };
  var sources = {};
  var generation = 0;
  var lastClockMinute = -1;
  var lastRenderMinute = -1;
  var endpoints = {
    forecast: "https://api.open-meteo.com/v1/forecast",
    places: "https://geocoding-api.open-meteo.com/v1/search"
  };
  function read(key) {
    try { return JSON.parse(localStorage.getItem("dayframe." + key)); }
    catch (error) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem("dayframe." + key, JSON.stringify(value)); }
    catch (error) { /* The display still works when storage is denied. */ }
  }
  function node(tag, name, value) {
    var element = document.createElement(tag);
    if (name) element.className = name;
    if (value !== undefined) element.textContent = value;
    return element;
  }
  function say(id, value) { byId(id).textContent = value; }
  function pad(number) { return ("0" + number).slice(-2); }
  function clock(date) { return pad(date.getHours()) + ":" + pad(date.getMinutes()); }
  function degrees(number) { return typeof number === "number" ? Math.round(number) + "°" : "—"; }
  function weekDay(date) { return date.toLocaleDateString("en-GB", { weekday: "short" }); }
  function dayStart(date) { return new Date(date.getFullYear(), date.getMonth(), date.getDate()); }
  function upcomingLabel(date, now) {
    return +dayStart(date) === +dayStart(now) ? "Today" : weekDay(date);
  }
  function request(endpoint, params) {
    var url = android ? "/data/" + endpoint : endpoints[endpoint];
    var query = Object.keys(params).map(function (key) {
      return encodeURIComponent(key) + "=" + encodeURIComponent(params[key]);
    }).join("&");
    return new Promise(function (resolve, reject) {
      var xhr = new XMLHttpRequest();
      xhr.open("GET", url + "?" + query);
      xhr.timeout = 13000;
      xhr.onload = function () {
        if (xhr.status < 200 || xhr.status >= 300) {
          var error = new Error("Provider returned HTTP " + xhr.status);
          error.status = xhr.status;
          reject(error);
          return;
        }
        try { resolve(JSON.parse(xhr.responseText)); }
        catch (error) { reject(error); }
      };
      xhr.onerror = xhr.ontimeout = function () { reject(new Error("Could not reach data provider")); };
      xhr.send();
    });
  }
  function forecast() {
    return request("forecast", {
      latitude: settings.place.latitude, longitude: settings.place.longitude,
      current: "temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day,wind_speed_10m",
      hourly: "temperature_2m,apparent_temperature,relative_humidity_2m,precipitation_probability,weather_code",
      daily: "weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset,precipitation_probability_max,wind_speed_10m_max",
      forecast_days: 7, timezone: "auto", timeformat: "unixtime"
    }).then(function (data) {
      if (!data.current || !data.hourly || !data.daily || !Array.isArray(data.daily.time)) {
        throw new Error("Forecast format changed");
      }
      return data;
    });
  }
  function createSource(name, identity, interval, maxAge, load) {
    var key = name + "." + identity;
    var cached = read(name);
    cached = cached && cached.key === key ? cached : null;
    return { name: name, key: key, interval: interval, maxAge: maxAge, load: load,
      result: cached, next: 0, pending: false, failed: false };
  }
  function resetSources() {
    generation += 1;
    sources = {
      weather: createSource("weather", "7d:" + settings.place.latitude + "," + settings.place.longitude, 30 * minute, 180 * minute, forecast)
    };
  }
  function updateSource(source, now, force) {
    if (source.pending || (!force && now < source.next)) return;
    var currentGeneration = generation;
    source.pending = true;
    source.load().then(function (data) {
      if (currentGeneration !== generation) return;
      source.result = { key: source.key, at: Date.now(), data: data };
      source.next = Date.now() + source.interval;
      source.pending = source.failed = false;
      write(source.name, source.result);
      render();
    }, function () {
      if (currentGeneration !== generation) return;
      source.next = Date.now() + (source.failed ? Math.min(source.interval, 5 * minute) : minute);
      source.pending = false;
      source.failed = true;
      render();
    });
  }
  function sourceData(source, now) {
    return source.result && now - source.result.at <= source.maxAge ? source.result.data : null;
  }
  function pump(force) {
    if (document.hidden || settings.demo) return;
    var now = Date.now();
    updateSource(sources.weather, now, force);

  }
  function stamp(source, valid, freshPrefix) {
    if (!source.result || !valid) return source.failed ? "Unavailable" : "Connecting…";
    var old = Date.now() - source.result.at > source.interval * 1.25;
    return (source.failed || old ? "Cached " : freshPrefix || "Updated ") + clock(new Date(source.result.at));
  }
  function demoWeather(now) {
    var offset = -now.getTimezoneOffset() * 60;
    var start = +dayStart(now) / 1000;
    var days = Array.from({ length: 7 }, function (_, index) { return start + index * 86400; });
    var times = Array.from({ length: 168 }, function (_, index) { return start + index * 3600; });
    var temp = times.map(function (_, index) {
      return Math.round(7 + Math.sin((index - 7) * Math.PI / 12) * 5 + Math.floor(index / 24) % 4);
    });
    return {
      utc_offset_seconds: offset,
      current: { temperature_2m: 8, apparent_temperature: 5, relative_humidity_2m: 72,
        weather_code: 2, is_day: 1, wind_speed_10m: 14 },
      hourly: {
        time: times, temperature_2m: temp,
        apparent_temperature: temp.map(function (value, index) { return value - 2 - (index % 3 === 0 ? 1 : 0); }),
        relative_humidity_2m: temp.map(function (value) { return 97 - value * 3; }),
        precipitation_probability: times.map(function (_, index) { return index % 24 >= 17 ? 58 : 20; }),
        weather_code: times.map(function (_, index) { return index % 24 >= 17 ? 61 : 2; })
      },
      daily: { time: days, weather_code: [2, 61, 3, 73, 0, 95, 45],
        temperature_2m_max: [12, 9, 8, 3, 11, 13, 9], temperature_2m_min: [4, 3, 3, -2, 5, 6, 3],
        precipitation_probability_max: [58, 90, 30, 65, 12, 92, 24], wind_speed_10m_max: [14, 21, 12, 15, 8, 34, 9],
        sunrise: days.map(function (time) { return time + 7 * 3600; }),
        sunset: days.map(function (time) { return time + 18 * 3600; }) }
    };
  }
  function demoTransit(now) {
    return { rows: [
      { line: "[route removed]", mode: "SBAHN", destination: "Wolfratshausen", delay: 0, realtime: true, demoDirection: "out" },
      { line: "134", mode: "BUS", destination: "Fürstenried West", delay: 2, realtime: true, demoDirection: "out" },
      { line: "[route removed]", mode: "SBAHN", destination: "München Hbf", delay: 0, realtime: true, demoDirection: "in" },
      { line: "63", mode: "BUS", destination: "Rotkreuzplatz", cancelled: true, demoDirection: "in" }
    ].map(function (row, index) {
      row.time = +now + [4, 9, 13, 18][index] * minute;
      return row;
    }) };
  }
  function usingTheme(now) {
    if (settings.theme !== "auto") return settings.theme;
    var weather = settings.demo ? demoWeather(now) : sourceData(sources.weather, +now);
    var daily = weather && weather.daily;
    var time = +now / 1000;
    if (daily && daily.sunrise && daily.sunset && daily.sunrise.length === daily.sunset.length) {
      var index = daily.sunrise.findIndex(function (sunrise) {
        return typeof sunrise === "number" &&
          indexForDay(sunrise, weather.utc_offset_seconds) === indexForDay(time, weather.utc_offset_seconds);
      });
      if (index >= 0 && typeof daily.sunset[index] === "number") {
        return time >= daily.sunrise[index] && time < daily.sunset[index] ? "day" : "night";
      }
    }
    return now.getHours() >= 21 || now.getHours() < 7 ? "night" : "day";
  }
  function indexForDay(seconds, offset) { return Math.floor((seconds + (offset || 0)) / 86400); }
  function applyDisplay(now) {
    var theme = usingTheme(now);
    document.body.setAttribute("data-theme", theme);
    var toggleLabel = theme === "night" ? "Switch to Day mode" : "Switch to Night mode";
    byId("toggle-theme").setAttribute("aria-label", toggleLabel);
    byId("toggle-theme").setAttribute("title", toggleLabel);
    if (android) android.display(settings.awake, theme === "night" ? Number(settings.brightness) : 0);
    if (screenLock && (!settings.awake || document.hidden)) screenLock.release();
    if (!android && !screenLock && !lockPending && settings.awake && !document.hidden && navigator.wakeLock) {
      lockPending = true;
      navigator.wakeLock.request("screen").then(function (lock) {
        lockPending = false;
        screenLock = lock;
        lock.addEventListener("release", function () { screenLock = null; });
        if (!settings.awake || document.hidden) lock.release();
      }, function () { lockPending = false; });
    }
  }
  var screenLock = null;
  var lockPending = false;
  function futureHours(weather, now) {
    if (!weather) return [];
    var data = weather.hourly;
    var cutoff = Math.floor(+now / 3600000) * 3600;
    return data.time.map(function (time, index) {
      return { time: time, temperature: data.temperature_2m[index], rain: data.precipitation_probability[index] };
    }).filter(function (hour) { return hour.time >= cutoff && typeof hour.temperature === "number"; }).slice(0, 12);
  }
  function renderDepartures(transit, now) {
    var list = byId("departures");
    list.textContent = "";
    var direction = settings.direction || "all";
    var upcoming = transit ? transit.rows.filter(function (row) { return row.time >= +now - 30000; })
      .sort(function (a, b) { return a.time - b.time; }) : [];
    var rows = upcoming.filter(function (row) {
      return direction === "all" || row.demoDirection === direction;
    }).slice(0, 4);
    Array.prototype.forEach.call(byId("direction-picker").children, function (button) {
      button.setAttribute("aria-pressed", String(button.getAttribute("data-direction") === direction));
    });
    rows.forEach(function (item) {
      var row = node("div", "row");
      var line = node("span", "line", item.line);
      line.setAttribute("data-mode", item.mode);
      row.appendChild(line);
      row.appendChild(node("span", "destination", item.destination));
      if (item.cancelled) row.appendChild(node("span", "exception", "Cancelled"));
      else if (item.delay > 0) row.appendChild(node("span", "exception", "+" + item.delay));
      row.appendChild(node("span", "eta", item.cancelled || !item.realtime ? clock(new Date(item.time)) :
        Math.max(0, Math.ceil((item.time - +now) / minute)) + " min"));
      list.appendChild(row);
    });
    say("stop-name", "Example");
    var affected = rows.filter(function (row) { return row.incident; })[0];
    var message = affected ? affected.line + " · " + affected.incident :
      rows.length ? "" : "No example departures in this direction.";
    say("transit-status", message);
    byId("transit-status").className = affected ? "empty incident" : "empty";
    byId("transit-status").title = affected ? message : "";
    byId("transit-status").hidden = !message;
    return rows;
  }
  var calendar = { state: "waiting", events: [] };
  var calendarNext = 0;
  function refreshCalendar(force) {
    if (!android || settings.demo || !settings.showAgenda || document.hidden || (!force && Date.now() < calendarNext)) return;
    var now = new Date();
    var until = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7);
    calendarNext = Date.now() + 3 * minute;
    android.loadCalendar(+now, +until);
  }
  window.dayframeCalendar = function (result) {
    calendar = result;
    render();
  };
  window.dayframeResume = function () { tick(true); };
  function renderEvents(now) {
    var list = byId("events");
    list.textContent = "";
    var demoEvent = [{ title: "Coffee in town", start: +now + 90 * minute },
      { title: "Dinner with friends", start: +now + 4 * 60 * minute },
      { title: "Swim practice", start: +now + 23 * 60 * minute }];
    var items = (settings.demo ? demoEvent : calendar.events).filter(function (event) {
      return !event.end || event.end > +now;
    }).slice(0, settings.layout === "numbers" ? 3 : 1);
    items.forEach(function (event) {
      var row = node("div", "agenda-row");
      var date = new Date(event.start);
      var label = event.allDay ? event.dayLabel : upcomingLabel(date, now);
      var eventTime = event.allDay ? label + " · All day" : label + " · " + clock(date);
      row.appendChild(node("time", "event-time", eventTime));
      row.appendChild(node("span", "event", event.title));
      list.appendChild(row);
    });
    byId("connect-calendar").hidden = !android || settings.demo || calendar.state !== "permission";
    say("agenda-empty", items.length ? "" : !android ? "Connect your device calendar in the Android app." :
      calendar.state === "permission" ? "Connect a calendar already synced to this tablet." :
      calendar.state === "error" ? "Calendar unavailable." :
      calendar.state === "ready" ? "No events in the next 7 days." : "Loading calendar…");
    byId("agenda-empty").hidden = !!items.length;
    return items;
  }
  function render() {
    var now = new Date();
    lastRenderMinute = Math.floor(+now / minute);
    var weather = settings.demo ? demoWeather(now) : sourceData(sources.weather, +now);
    var transit = demoTransit(now);
    var hour = now.getHours();
    var greeting = hour < 12 ? "Good morning." : hour < 18 ? "Good afternoon." : "Good evening.";
    if (document.body.getAttribute("data-theme") !== usingTheme(now)) applyDisplay(now);
    say("greeting", greeting);
    say("place", settings.place.name);
    say("weather-status", settings.demo ? "Example" : stamp(sources.weather, weather, "As of "));
    byId("transit-card").hidden = !settings.showTransit;
    byId("agenda-card").hidden = !settings.showAgenda;
    var hours = futureHours(weather, now);
    var commutes = window.dayframeCommutes.render(settings, +now);
    window.dayframeDrive.render(settings.showTransit);
    var rows = settings.showTransit && !commutes ? renderDepartures(transit, now) : [];
    var agenda = settings.showAgenda ? renderEvents(now) : [];
    window.dayframeWeather.render(weather, now);
    fitNumbersLayout();
    var facts = [];
    var wet = hours.slice(0, 6).filter(function (point) { return point.rain >= 55; })[0];
    var disruption = rows.filter(function (row) { return row.cancelled || row.delay >= 5 || row.incident; })[0];
    var current = weather && weather.current;
    if (current && typeof current.temperature_2m === "number") {
      facts.push("It's " + degrees(current.temperature_2m) +
        (typeof current.apparent_temperature === "number" ? " and feels like " + degrees(current.apparent_temperature) : "") + ".");
    }
    var high = weather && weather.daily.temperature_2m_max[0];
    if (wet) facts.push("Rain is likely around " + clock(new Date(wet.time * 1000)) + ".");
    else if (typeof high === "number") facts.push("Today's high is " + degrees(high) + ".");
    if (settings.demo && disruption) {
      if (disruption.cancelled) facts.push("A " + disruption.line + " departure is cancelled.");
      else if (disruption.delay >= 5) facts.push("The " + disruption.line + " is " + disruption.delay + " minutes late.");
      else facts.push("There's a service alert on the " + disruption.line + ".");
    } else if (settings.demo && rows.length) {
      facts.push("The next " + rows[0].line + " is " + (rows[0].realtime ? "expected" : "scheduled") +
        " at " + clock(new Date(rows[0].time)) + ".");
    }
    var nextEvent = agenda.filter(function (event) { return !event.allDay && event.start >= +now; })[0];
    if (nextEvent) {
      var eventDate = new Date(nextEvent.start);
      facts.push("Your next event is " + upcomingLabel(eventDate, now).toLowerCase() + " at " + clock(eventDate) + ".");
    }
    var fallback = facts.slice();
    if (nextEvent) fallback[fallback.length - 1] = upcomingLabel(eventDate, now) + " at " +
      clock(eventDate) + " · " + nextEvent.title.slice(0, 60).replace(/[.!?]+$/, "") + ".";
    if (!fallback.length) fallback.push("No live updates are available yet.");
    if (fallback.length < 2) fallback.push("The dashboard will update when more data arrives.");
    window.dayframeBriefing(fallback, facts, {
      endpoint: settings.aiEndpoint, token: settings.aiToken, demo: settings.demo, refresh: render
    }, function (summary) {
      say("briefing", summary);
      say("briefing-full", summary);
    });
    var status = settings.demo ? "Example weather and agenda · change in Settings" :
      (navigator.onLine === false ? "Offline · showing available cached data" : "Weather " + stamp(sources.weather, weather).toLowerCase() +
        (settings.showTransit ? " · Example departures" : ""));
    say("status", status);
  }
  function tick(force) {
    var now = new Date();
    var thisMinute = Math.floor(+now / minute);
    if (thisMinute !== lastClockMinute || force) {
      lastClockMinute = thisMinute;
      say("clock", clock(now));
      byId("clock").dateTime = now.toISOString();
      say("date", now.toLocaleDateString("en-GB", { weekday: "long" }) + ", " +
        now.toLocaleDateString("en-GB", { day: "numeric", month: "short" }));
      applyDisplay(now);
    }
    pump(force);
    refreshCalendar(force);
    if (thisMinute !== lastRenderMinute || force) render();
  }
  function options(id, values, field) {
    var select = byId(id);
    select.textContent = "";
    values.forEach(function (value) {
      var label = value.name + (value.detail ? " · " + value.detail : "");
      var option = node("option", "", label);
      option.value = JSON.stringify(value);
      select.appendChild(option);
    });
    if (values.length) select.selectedIndex = 0;
    byId(field).setAttribute("aria-invalid", values.length ? "false" : "true");
  }
  var placeSearch = 0;
  function searchPlace() {
    var value = byId("place-query").value.trim();
    var current = ++placeSearch;
    if (value.length < 2) { say("settings-status", "Enter at least two characters."); return; }
    say("settings-status", "Searching.");
    request("places", { name: value, count: 8, language: "en" }).then(function (response) {
      if (current !== placeSearch) return;
      var results = (response.results || []).map(function (place) {
        return { name: place.name, latitude: place.latitude, longitude: place.longitude,
          detail: [place.admin1, place.country].filter(Boolean).join(", ") };
      });
      if (results.length) options("place-result", results, "place-query");
      say("settings-status", results.length ? "Choose a result, then save." : "No results found.");
    }, function () {
      if (current === placeSearch) say("settings-status", "Search unavailable. Try again when online.");
    });
  }
  function openSettings() {
    byId("show-commutes").checked = settings.showCommutes !== false;
    byId("theme").value = settings.theme;
    byId("show-transit").checked = settings.showTransit;
    byId("show-agenda").checked = settings.showAgenda;
    byId("keep-awake").checked = settings.awake;
    byId("night-brightness").value = settings.brightness;
    byId("prefer-demo").checked = settings.demo;
    byId("ai-endpoint").value = settings.aiEndpoint || "";
    byId("ai-token").value = settings.aiToken || "";
    byId("place-query").value = "";
    byId("brightness-option").hidden = byId("night-brightness").hidden = !android;
    if (!android) byId("night-brightness").style.display = "none";
    options("place-result", [settings.place], "place-query");
    say("settings-status", "");
    byId("settings-overlay").hidden = false;
    byId("theme").focus();
  }
  window.dayframeCloseSettings = function () {
    if (window.dayframeWeather.closeDetail()) return true;
    if (window.dayframeCommutes.close()) return true;
    if (!byId("briefing-overlay").hidden) {
      byId("briefing-overlay").hidden = true;
      byId("briefing").focus();
      return true;
    }
    if (byId("settings-overlay").hidden) return false;
    placeSearch += 1;
    byId("settings-overlay").hidden = true;
    byId("configure").focus();
    return true;
  };
  byId("settings").addEventListener("submit", function (event) {
    event.preventDefault();
    var endpoint = byId("ai-endpoint").value.trim();
    var token = byId("ai-token").value.trim();
    if ((endpoint || token) && (!/^https:\/\/[^\s/@?#]+\/dayframe\/briefing$/.test(endpoint) || !/^[a-zA-Z0-9._~-]{16,128}$/.test(token))) {
      say("settings-status", "Enter an HTTPS URL ending in /dayframe/briefing and its service token, or clear both fields.");
      return;
    }
    settings.aiEndpoint = endpoint;
    settings.aiToken = token;
    settings.theme = byId("theme").value;
    settings.place = JSON.parse(byId("place-result").value);
    settings.showTransit = byId("show-transit").checked;
    settings.showAgenda = byId("show-agenda").checked;
    settings.awake = byId("keep-awake").checked;
    settings.brightness = Number(byId("night-brightness").value);
    settings.demo = byId("prefer-demo").checked;
    settings.showCommutes = byId("show-commutes").checked;
    delete settings.trafficKey;
    write("settings", settings);
    resetSources();
    window.dayframeCloseSettings();
    tick(true);
  });
  function fitNumbersLayout() {
    var shell = byId("dashboard-shell");
    if (settings.layout !== "numbers" || window.innerWidth < 681 || !window.innerHeight) {
      if (shell.style.zoom) shell.style.zoom = "";
      if (shell.style.minHeight) shell.style.minHeight = "";
      return;
    }
    // Measure the content at its full size before using WebView's layout zoom.
    shell.style.zoom = "1";
    shell.style.minHeight = "0";
    var viewport = document.documentElement.clientHeight || window.innerHeight;
    var height = shell.getBoundingClientRect().height;
    var zoom = height > viewport - 2 ? Math.floor((viewport - 2) / height * 1000) / 1000 : 1;
    shell.style.zoom = String(zoom);
    shell.style.minHeight = Math.floor((viewport - 2) / zoom) + "px";
    window.dayframeWeather.redrawTrend();
  }
  function applyLayout() {
    var numbers = settings.layout === "numbers";
    document.body.setAttribute("data-layout", numbers ? "numbers" : "full");
    byId("toggle-layout").setAttribute("aria-pressed", String(numbers));
    say("toggle-layout", numbers ? "Full view" : "Numbers");
  }
  byId("toggle-layout").onclick = function () {
    settings.layout = settings.layout === "numbers" ? "full" : "numbers";
    delete settings.trafficKey;
    write("settings", settings);
    applyLayout();
    render();
  };
  applyLayout();
  byId("configure").onclick = openSettings;
  byId("toggle-theme").onclick = function () {
    var now = new Date();
    settings.theme = usingTheme(now) === "night" ? "day" : "night";
    write("settings", settings);
    applyDisplay(now);
    render();
  };
  byId("briefing").onclick = function () {
    byId("briefing-overlay").hidden = false;
    byId("close-briefing").focus();
  };
  byId("close-briefing").onclick = window.dayframeCloseSettings;
  byId("cancel").onclick = window.dayframeCloseSettings;
  byId("refresh").onclick = function () { tick(true); };
  byId("find-place").onclick = searchPlace;
  byId("direction-picker").addEventListener("click", function (event) {
    var direction = event.target.getAttribute("data-direction");
    if (!direction) return;
    settings.direction = direction;
    write("settings", settings);
    render();
  });
  byId("place-query").addEventListener("keydown", function (event) {
    if (event.key === "Enter") { event.preventDefault(); searchPlace(); }
  });
  byId("connect-calendar").onclick = function () { if (android) android.connectCalendar(); };
  byId("fullscreen").hidden = !!android || !(document.documentElement.requestFullscreen || document.documentElement.webkitRequestFullscreen);
  byId("fullscreen").onclick = function () {
    var root = document.documentElement;
    var fullscreen = root.requestFullscreen || root.webkitRequestFullscreen;
    if (fullscreen) {
      var completion = fullscreen.call(root);
      if (completion && completion.catch) completion.catch(function () { say("settings-status", "Full screen is unavailable."); });
    }
  };
  document.addEventListener("keydown", function (event) { if (event.key === "Escape") window.dayframeCloseSettings(); });
  document.addEventListener("visibilitychange", function () { tick(!document.hidden); });
  window.addEventListener("online", function () { tick(true); });
  window.addEventListener("offline", render);
  var resizeTimer;
  window.addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 150);
  });
  resetSources();
  tick(true);
  setInterval(function () { tick(false); }, 10000);
}());
