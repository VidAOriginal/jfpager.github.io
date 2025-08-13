self.addEventListener("install", e => self.skipWaiting());
self.addEventListener("activate", e => self.clients.claim());

let ntfyAbort;

self.addEventListener("message", e => {
  if (e.data.action === "subscribe") {
    startNtfyStream(e.data.server, e.data.topic);
  }
});

function startNtfyStream(server, topic) {
  if (ntfyAbort) ntfyAbort.abort();
  ntfyAbort = new AbortController();
  fetch(`${server}/${topic}/json`, { signal: ntfyAbort.signal })
    .then(resp => {
      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      function read() {
        reader.read().then(({ done, value }) => {
          if (done) return;
          buf += decoder.decode(value, { stream: true });
          let lines = buf.split("\n");
          buf = lines.pop();
          for (let line of lines) {
            if (!line.trim()) continue;
            try {
              const msg = JSON.parse(line);
              if (msg.event === "message") {
                saveMessage(msg.title || "Alarm", msg.message || "");
                showNotification(msg.title || "Alarm", msg.message || "");
              }
            } catch (err) { }
          }
          read();
        });
      }
      read();
    })
    .catch(err => console.error("ntfy-Stream Fehler:", err));
}

function saveMessage(title, body) {
  const req = indexedDB.open("alarmDB", 1);
  req.onupgradeneeded = e => e.target.result.createObjectStore("messages", { keyPath: "id", autoIncrement: true });
  req.onsuccess = e => {
    const db = e.target.result;
    const tx = db.transaction("messages", "readwrite");
    tx.objectStore("messages").add({ title, body, time: Date.now() });
    tx.oncomplete = () => self.clients.matchAll().then(clients =>
      clients.forEach(c => c.postMessage("new-message"))
    );
  };
}

function showNotification(title, body) {
  self.registration.showNotification(title, {
    body,
    icon: "/icons/icon-192.png",
    badge: "/icons/badge.png",
    vibrate: [200, 100, 200]
  });
}

self.addEventListener("notificationclick", e => {
  e.notification.close();
  e.waitUntil(clients.openWindow("/"));
});
