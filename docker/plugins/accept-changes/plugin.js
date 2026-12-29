(function (window) {
  function notifyTop(payload) {
    try {
      if (window.top && window.top !== window) {
        window.top.postMessage(payload, '*');
      }
    } catch {
      // Ignore postMessage errors if top window is unavailable.
    }
  }

  function replyToSource(event, payload) {
    try {
      var targetOrigin = event.origin && event.origin !== 'null' ? event.origin : '*';
      if (event.source && typeof event.source.postMessage === 'function') {
        event.source.postMessage(payload, targetOrigin);
      } else {
        notifyTop(payload);
      }
    } catch {
      notifyTop(payload);
    }
  }

  function signalReady() {
    notifyTop({
      type: 'onlyoffice-plugin:ready',
      guid: window.Asc.plugin.info ? window.Asc.plugin.info.guid : 'accept-changes',
    });
  }

  function signalThemeChanged(theme) {
    var themeData = {};
    if (theme && typeof theme === 'object') {
      for (var key in theme) {
        if (
          Object.prototype.hasOwnProperty.call(theme, key)
          && (typeof theme[key] === 'string' || typeof theme[key] === 'number')
        ) {
          themeData[key] = theme[key];
        }
      }
    }
    notifyTop({
      type: 'onlyoffice-plugin:theme-changed',
      theme: themeData,
    });
  }

  window.Asc.plugin.onThemeChanged = function (theme) {
    if (typeof window.Asc.plugin.onThemeChangedBase === 'function') {
      window.Asc.plugin.onThemeChangedBase(theme);
    }
    signalThemeChanged(theme);
  };

  window.Asc.plugin.init = function () {
    try {
      window.Asc.plugin.callCommand(
        function () {
          if (typeof Api !== 'undefined' && typeof Api.GetDocument === 'function') {
            var oDocument = Api.GetDocument();
            if (oDocument && typeof oDocument.SetTrackRevisions === 'function') {
              oDocument.SetTrackRevisions(true);
            }
          }
        },
        false,
        true,
        signalReady,
      );
    } catch {
      signalReady();
    }
  };

  window.Asc.plugin.button = function () {};

  window.addEventListener('message', function (event) {
    var data = event && event.data;
    if (!data || data.type !== 'onlyoffice-plugin:accept-all-changes') return;

    var requestId = data.requestId || null;
    try {
      window.Asc.plugin.callCommand(
        function () {
          var oDocument = Api.GetDocument();
          if (oDocument && typeof oDocument.AcceptAllRevisionChanges === 'function') {
            oDocument.AcceptAllRevisionChanges();
          }
          if (oDocument && typeof oDocument.SetTrackRevisions === 'function') {
            oDocument.SetTrackRevisions(true);
          }
        },
        false,
        true,
        function () {
          replyToSource(event, {
            type: 'onlyoffice-plugin:changes-accepted',
            requestId: requestId,
            ok: true,
          });
        },
      );
    } catch (err) {
      replyToSource(event, {
        type: 'onlyoffice-plugin:changes-accepted',
        requestId: requestId,
        ok: false,
        error: err && err.message ? err.message : 'Error al aceptar cambios.',
      });
    }
  });
})(window);
