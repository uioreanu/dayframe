(function () {
  "use strict";
  var byId = function (id) { return document.getElementById(id); };
  var metrics = [
    { key: "temperature_2m", label: "Temperature", unit: "°", day: "#327a65", night: "#84ccb2" },
    { key: "apparent_temperature", label: "Feels like", unit: "°", day: "#9b5b21", night: "#efb37d" },
    { key: "relative_humidity_2m", label: "Humidity", unit: "%", day: "#356980", night: "#8fc7e2" },
    { key: "wind_speed_10m", label: "Wind", unit: " km/h", day: "#665493", night: "#c5b6ed" }
  ];

  function pad(number) { return ("0" + number).slice(-2); }
  function getTime(seconds, offset) {
    var date = new Date((seconds + offset) * 1000);
    return pad(date.getUTCHours()) + ":" + pad(date.getUTCMinutes());
  }
  function dateAtPlace(seconds, offset) { return new Date((seconds + offset) * 1000); }
  function localDay(seconds, offset) { return Math.floor((seconds + offset) / 86400); }
  function format(number, unit) { return Number.isFinite(number) ? Math.round(number) + unit : "—"; }
  function offsetOf(weather, now) {
    return typeof weather.utc_offset_seconds === "number" ? weather.utc_offset_seconds : -now.getTimezoneOffset() * 60;
  }
  function condition(code) {
    if (code === 0 || code === 1) return ["Sunny", "☀️", "sun"];
    if (code === 2) return ["Partly cloudy", "🌤️", "cloud"];
    if (code === 3) return ["Overcast", "☁️", "cloud"];
    if (code === 45 || code === 48) return ["Fog", "🌫️", "fog"];
    if ((code >= 71 && code <= 77) || code === 85 || code === 86) return ["Snow", "🌨️", "snow"];
    if (code >= 95) return ["Thunderstorms", "⛈️", "storm"];
    if (code >= 51 && code <= 82) return ["Rain or showers", "🌧️", "rain"];
    return ["Conditions unavailable", "—", "cloud"];
  }
  function value(data, key, index) { return data[key] ? data[key][index] : null; }
  function dayPoints(weather, predicate) {
    var data = weather.hourly;
    return data.time.map(function (time, index) {
      return {
        time: time, temperature_2m: value(data, "temperature_2m", index),
        apparent_temperature: value(data, "apparent_temperature", index),
        relative_humidity_2m: value(data, "relative_humidity_2m", index),
        wind_speed_10m: value(data, "wind_speed_10m", index)
      };
    }).filter(function (point) { return predicate(point.time); });
  }
  function temperatureScale(points) {
    var values = [];
    points.forEach(function (point) {
      if (Number.isFinite(point.temperature_2m)) values.push(point.temperature_2m);
      if (Number.isFinite(point.apparent_temperature)) values.push(point.apparent_temperature);
    });
    if (!values.length) return [0, 10];
    var low = Math.floor(Math.min.apply(null, values) / 5) * 5;
    var high = Math.ceil(Math.max.apply(null, values) / 5) * 5;
    return [low, Math.max(low + 5, high)];
  }
  function draw(canvas, points, metric, scale, offset, theme, dashboard, showTime) {
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    if (!width || !height) return;
    var density = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * density;
    canvas.height = height * density;
    var context = canvas.getContext("2d");
    context.scale(density, density);
    var title = theme === "night" ? "#ecf4ed" : "#182e29";
    var rail = theme === "night" ? "#647973" : "#9ca9a0";
    var bar = theme === "ink" ? "#222" : metric[theme === "night" ? "night" : "day"];
    var start = dashboard ? 52 : 32;
    var end = width - (dashboard ? 22 : 18);
    var column = (end - start) / Math.max(1, points.length);
    var top = dashboard ? 17 : 14;
    var bottom = height - (dashboard && !showTime ? 7 : 19);
    var toY = function (amount) {
      return bottom - (bottom - top) * (amount - scale[0]) / (scale[1] - scale[0]);
    };
    var base = toY(Math.max(scale[0], Math.min(0, scale[1])));
    context.strokeStyle = rail;
    context.beginPath();
    [base, bottom, top].forEach(function (y) { context.moveTo(start, y + .5); context.lineTo(end, y + .5); });
    context.stroke();
    context.font = dashboard ? "600 14px sans-serif" : "14px sans-serif";
    context.fillStyle = title;
    context.textAlign = "left";
    context.fillText(scale[1] + metric.unit, 0, top + 4);
    context.fillText(scale[0] + metric.unit, 0, bottom + 5);
    context.textAlign = "center";
    var interval = dashboard ? (width < 420 ? 8 : 6) : (width < 360 ? 6 : 4);
    points.forEach(function (point, index) {
      var middle = start + (index + .5) * column;
      var amount = point[metric.key];
      var labelled = index % interval === 0;
      if (Number.isFinite(amount)) {
        var y = toY(amount);
        var size = Math.max(1, column - 3);
        context.fillStyle = bar;
        context.fillRect(middle - size / 2, Math.min(base, y), size, Math.max(1, Math.abs(y - base)));
        if (labelled) {
          context.fillStyle = title;
          var labelY = Math.max(12, y - 3);
          if (amount < 0 && y > base) labelY = Math.min(bottom - 2, y + 13);
          context.fillText(format(amount, metric.unit), middle, dashboard ? top - 4 : labelY);
        }
      }
      if (labelled && (!dashboard || showTime)) {
        context.fillStyle = title;
        context.fillText(getTime(point.time, offset), middle, height - 2);
      }
    });
  }
  function charts(container, points, offset) {
    var theme = document.body.getAttribute("data-theme");
    var dashboard = container.id === "hourly-charts";
    var key = JSON.stringify([points, offset, theme]);
    var size = function () { return container.clientWidth + "x" + container.clientHeight; };
    if (key === container.chartKey && size() === container.chartSize) return;
    container.chartKey = key;
    container.textContent = "";
    if (!points.length) {
      container.appendChild(Object.assign(document.createElement("p"), { className: "empty", textContent: "Hourly forecast unavailable." }));
      container.chartSize = size();
      return;
    }
    var sharedScale = temperatureScale(points);
    var shownMetrics = dashboard ? metrics.slice(0, 3) : metrics;
    var canvases = shownMetrics.map(function (metric) {
      var group = document.createElement("div");
      group.className = "chart-group";
      var heading = document.createElement("h3");
      heading.className = "chart-title";
      heading.textContent = metric.label;
      var numbers = points.map(function (point) { return point[metric.key]; }).filter(Number.isFinite);
      var range = document.createElement("span");
      range.textContent = numbers.length ? format(Math.min.apply(null, numbers), metric.unit) + " to " +
        format(Math.max.apply(null, numbers), metric.unit) : "Unavailable";
      heading.appendChild(range);
      group.appendChild(heading);
      var canvas = document.createElement("canvas");
      canvas.className = "chart";
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", metric.label + ": " + points.map(function (point) {
        return getTime(point.time, offset) + " " + format(point[metric.key], metric.unit);
      }).join(", "));
      group.appendChild(canvas);
      container.appendChild(group);
      return canvas;
    });
    canvases.forEach(function (canvas, index) {
      if (!canvas) return;
      var metric = shownMetrics[index];
      var scale = sharedScale;
      if (metric.unit === "%") scale = [0, 100];
      if (metric.key === "wind_speed_10m") {
        var wind = points.map(function (point) { return point.wind_speed_10m; }).filter(Number.isFinite);
        scale = [0, Math.max(10, Math.ceil(Math.max.apply(null, wind) / 10) * 10)];
      }
      draw(canvas, points, metric, scale, offset, theme, dashboard, index === canvases.length - 1);
    });
    container.chartSize = size();
  }

  function renderNumericForecast(weather, now, offset) {
    var hours = weather ? dayPoints(weather, function (time) { return time >= +now / 1000; }) : [];
    var readings = [6, 12, 18, 24].map(function (horizon) {
      var target = +now / 1000 + horizon * 3600;
      var closest = null;
      var distance = 1801;
      hours.forEach(function (point) {
        var delta = Math.abs(point.time - target);
        if (delta < distance) {
          closest = point;
          distance = delta;
        }
      });
      return { horizon: horizon, point: closest };
    });
    var body = byId("forecast-readings");
    var key = JSON.stringify([readings, offset]);
    if (body.readingsKey === key) return;
    body.readingsKey = key;
    body.textContent = "";
    readings.forEach(function (reading) {
      var row = document.createElement("tr");
      var label = document.createElement("th");
      label.setAttribute("scope", "row");
      label.textContent = reading.horizon + "h";
      if (reading.point) {
        var time = document.createElement("small");
        time.style.display = "block";
        time.style.fontSize = "12px";
        time.textContent = getTime(reading.point.time, offset);
        label.appendChild(time);
      }
      row.appendChild(label);
      metrics.slice(0, 2).forEach(function (metric) {
        var cell = document.createElement("td");
        var point = reading.point;
        cell.textContent = format(point && point[metric.key], metric.unit);
        if (point) cell.title = "Forecast at " + getTime(point.time, offset);
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
  }

  function drawWeeklyTrend(week, highs) {
    var canvas = byId("week-trend");
    var width = canvas.clientWidth;
    var height = canvas.clientHeight;
    if (!width || !height) return;
    var theme = document.body.getAttribute("data-theme");
    var bounds = canvas.getBoundingClientRect();
    var pixelsToCanvas = width / (bounds.width || width);
    var centers = Array.prototype.map.call(week.children, function (day) {
      var box = day.getBoundingClientRect();
      return (box.left - bounds.left + box.width / 2) * pixelsToCanvas;
    });
    var key = JSON.stringify([highs, centers, width, height, theme]);
    if (canvas.trendKey === key) return;
    canvas.trendKey = key;
    var scale = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = width * scale;
    canvas.height = height * scale;
    var context = canvas.getContext("2d");
    if (!context) return;
    context.scale(scale, scale);
    var available = highs.filter(Number.isFinite);
    if (available.length < 2) return;
    var low = Math.min.apply(null, available);
    var high = Math.max.apply(null, available);
    var middle = (low + high) / 2;
    var range = Math.max(4, high - low);
    context.lineJoin = "round";
    context.lineCap = "round";
    context.beginPath();
    var connected = false;
    centers.forEach(function (x, index) {
      var degrees = highs[index];
      if (!Number.isFinite(degrees)) { connected = false; return; }
      var y = height / 2 - (degrees - middle) / range * height * .60;
      if (connected) context.lineTo(x, y); else context.moveTo(x, y);
      connected = true;
    });
    context.strokeStyle = theme === "night" ? "#061c18" : theme === "ink" ? "#fff" : "#1d544b";
    context.lineWidth = 8;
    context.stroke();
    context.strokeStyle = theme === "ink" ? "#202020" : "#fff";
    context.lineWidth = 5;
    context.stroke();
  }

  var weatherData = null;
  var forecastDate = null;
  var detailDay = null;
  var detailIndex = -1;
  function detail() {
    if (detailIndex < 0 || !weatherData) return;
    var data = weatherData;
    var daily = data.daily;
    var offset = offsetOf(data, forecastDate);
    var index = daily.time.indexOf(detailDay);
    if (index < 0) { closeDetail(); return; }
    detailIndex = index;
    var day = detailDay;
    byId("forecast-title").textContent = dateAtPlace(day, offset).toLocaleDateString("en-GB", {
      timeZone: "UTC", weekday: "long", day: "numeric", month: "short"
    });
    var summary = [
      condition(value(daily, "weather_code", index))[0],
      "High " + format(value(daily, "temperature_2m_max", index), "°"),
      "Low " + format(value(daily, "temperature_2m_min", index), "°")
    ];
    var precipitation = value(daily, "precipitation_probability_max", index);
    var wind = value(daily, "wind_speed_10m_max", index);
    if (Number.isFinite(precipitation)) summary.push("Precipitation up to " + format(precipitation, "%"));
    if (Number.isFinite(wind)) summary.push("Wind up to " + format(wind, " km/h"));
    byId("forecast-summary").textContent = summary.join(" · ");
    charts(byId("daily-charts"), dayPoints(data, function (time) {
      return localDay(time, offset) === localDay(day, offset);
    }), offset);
  }
  var detailTrigger = null;
  function openDetail(index, trigger) {
    detailTrigger = trigger;
    detailIndex = index;
    detailDay = weatherData.daily.time[index];
    var overlay = byId("forecast-overlay");
    overlay.hidden = false;
    overlay.scrollTop = 0;
    detail();
    byId("close-forecast").focus();
  }
  function closeDetail() {
    if (detailIndex < 0) return false;
    var button = byId("forecast-day-" + detailIndex);
    detailIndex = -1;
    detailDay = null;
    byId("forecast-overlay").hidden = true;
    if (detailTrigger) detailTrigger.focus();
    else if (button) button.focus();
    detailTrigger = null;
    return true;
  }
  byId("close-forecast").onclick = closeDetail;
  byId("current-weather-icon").onclick = function () { if (weatherData && weatherData.daily) openDetail(0, this); };

  window.dayframeWeather = {
    redrawTrend: function () {
      var daily = weatherData && weatherData.daily;
      drawWeeklyTrend(byId("week"), daily ? (daily.temperature_2m_max || []).slice(0, 7) : []);
    },
    render: function (weather, now) {
      weatherData = weather;
      forecastDate = now;
      var current = weather && weather.current;
      var daily = weather && weather.daily;
      var offset = weather ? offsetOf(weather, now) : 0;
      byId("temperature").textContent = format(current && current.temperature_2m, "°");
      byId("feels-now").textContent = format(current && current.apparent_temperature, "°");
      var currentIcon = byId("current-weather-icon");
      var reading = condition(current && current.weather_code);
      var clearNight = current && current.weather_code <= 1 && current.is_day === 0;
      currentIcon.textContent = clearNight ? "🌙" : reading[1];
      currentIcon.setAttribute("aria-label", (clearNight ? "Clear skies" : reading[0]) + " · Show today’s weather charts");
      currentIcon.title = clearNight ? "Clear skies" : reading[0];
      currentIcon.disabled = !(daily && daily.time.length);
      var todayCode = daily ? value(daily, "weather_code", 0) : null;
      var scene = condition(todayCode)[2];
      var futureCode = todayCode;
      if (weather && weather.hourly.weather_code) {
        var target = +now / 1000 + 3 * 3600;
        var sample = weather.hourly.time.findIndex(function (time) { return time >= target; });
        if (sample >= 0 && Number.isFinite(weather.hourly.weather_code[sample])) futureCode = weather.hourly.weather_code[sample];
      }
      byId("numbers-art").setAttribute("data-scene", condition(futureCode)[2]);
      byId("weather-art").setAttribute("data-scene", scene);
      byId("hourly-art").setAttribute("data-scene", scene);
      var week = byId("week");
      var cardData = daily ? [daily.time.slice(0, 7), daily.weather_code, daily.temperature_2m_max, daily.temperature_2m_min, offset] : [];
      var cardKey = JSON.stringify(cardData);
      if (week.cardKey !== cardKey) {
        week.cardKey = cardKey;
        week.textContent = "";
        if (daily) cardData[0].forEach(function (seconds, index) {
          var button = document.createElement("button");
          button.id = "forecast-day-" + index;
          button.type = "button";
          button.className = "week-day";
          var day = document.createElement("strong");
          day.textContent = index === 0 ? "Today" : dateAtPlace(seconds, offset).toLocaleDateString("en-GB", { timeZone: "UTC", weekday: "short" });
          button.appendChild(day);
          var forecast = condition(value(daily, "weather_code", index));
          var symbol = document.createElement("span");
          symbol.className = "symbol";
          symbol.setAttribute("aria-hidden", "true");
          symbol.textContent = forecast[1];
          var readings = document.createElement("span");
          readings.className = "day-values";
          readings.appendChild(symbol);
          var temperatures = document.createElement("span");
          temperatures.className = "day-range";
          var high = format(value(daily, "temperature_2m_max", index), "°");
          var low = format(value(daily, "temperature_2m_min", index), "°");
          temperatures.textContent = high;
          var min = document.createElement("span");
          min.className = "low";
          min.textContent = low;
          temperatures.appendChild(min);
          readings.appendChild(temperatures);
          button.appendChild(readings);
          button.setAttribute("aria-label", day.textContent + ", " + forecast[0] + ", high " + high + ", low " + low + ". Show details");
          button.onclick = function () { openDetail(index, this); };
          week.appendChild(button);
        });
      }
      var numbersOnly = document.body.getAttribute("data-layout") === "numbers";
      byId("numeric-forecast").hidden = !numbersOnly;
      byId("hourly-charts").hidden = numbersOnly;
      byId("week-trend").hidden = !daily;
      drawWeeklyTrend(week, daily ? (daily.temperature_2m_max || []).slice(0, 7) : []);
      if (numbersOnly) {
        renderNumericForecast(weather, now, offset);
      } else {
        var start = Math.floor((+now / 1000 + offset) / 3600) * 3600 - offset;
        var points = weather ? dayPoints(weather, function (time) { return time >= start; }).slice(0, 24) : [];
        charts(byId("hourly-charts"), points, offset);
      }
      if (!weather) closeDetail(); else detail();
    },
    closeDetail: closeDetail
  };
}());
