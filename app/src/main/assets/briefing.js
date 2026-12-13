(function () {
  "use strict";
  var currentKey = "";
  var currentSummary = "";
  var requestPending = false;
  var nextRequest = 0;
  var tokenAtLastRequest = "";
  var endpointAtLastRequest = "";

  function summarize(fallback, facts, options, display) {
    var key = JSON.stringify(facts);
    if (options.endpoint !== endpointAtLastRequest || options.token !== tokenAtLastRequest) {
      currentKey = currentSummary = "";
      nextRequest = 0;
    }
    display(currentKey === key ? currentSummary : fallback.join(" "));
    if (!options.endpoint || !options.token || options.demo || !facts.length || document.hidden ||
        key === currentKey || requestPending || Date.now() < nextRequest) return;

    var request = new XMLHttpRequest();
    requestPending = true;
    endpointAtLastRequest = options.endpoint;
    tokenAtLastRequest = options.token;
    nextRequest = Date.now() + 15 * 60 * 1000;
    request.open("POST", options.endpoint);
    request.timeout = 12000;
    request.setRequestHeader("Content-Type", "application/json");
    request.setRequestHeader("Authorization", "Bearer " + options.token);
    request.onloadend = function () {
      requestPending = false;
      if (request.status !== 200 || options.endpoint !== endpointAtLastRequest ||
          options.token !== tokenAtLastRequest) return;
      try {
        var sentences = JSON.parse(request.responseText).sentences;
        if (!Array.isArray(sentences) || sentences.length < 2 || sentences.length > 4 ||
            !sentences.every(function (sentence) {
              return typeof sentence === "string" && sentence.trim().length > 0 && sentence.length <= 110;
            })) return;
        currentKey = key;
        currentSummary = sentences.join(" ");
        options.refresh();
      } catch (error) {
        // The on-device briefing remains visible if the service fails.
      }
    };
    request.send(JSON.stringify({ facts: facts }));
  }

  window.dayframeBriefing = summarize;
}());
