import '../chunks/modulepreload-polyfill-DTsWB9Rp.js';
import { c as createLucideIcon, r as reactExports, s as sendMessage, j as jsxRuntimeExports, F as FloatingAvatar, m as motion, A as Activity, Z as Zap, a as client, R as React } from '../chunks/globals-tHxbchZ6.js';

/**
 * @license lucide-react v0.400.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */


const ExternalLink = createLucideIcon("ExternalLink", [
  ["path", { d: "M15 3h6v6", key: "1q9fwt" }],
  ["path", { d: "M10 14 21 3", key: "gplh6r" }],
  ["path", { d: "M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6", key: "a6xqqp" }]
]);

/**
 * @license lucide-react v0.400.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */


const Power = createLucideIcon("Power", [
  ["path", { d: "M12 2v10", key: "mnfbl" }],
  ["path", { d: "M18.4 6.6a9 9 0 1 1-12.77.04", key: "obofu9" }]
]);

function Popup() {
  const [state, setState] = reactExports.useState("idle");
  const [greeting, setGreeting] = reactExports.useState("");
  const [stats, setStats] = reactExports.useState({ score: 0, pending: 0 });
  const [settings, setSettings] = reactExports.useState(null);
  const [enabled, setEnabled] = reactExports.useState(true);
  reactExports.useEffect(() => {
    loadData();
  }, []);
  const loadData = async () => {
    const [greetRes, settingsRes, activityRes, todosRes] = await Promise.all([
      sendMessage("GET_GREETING"),
      sendMessage("GET_SETTINGS"),
      sendMessage("GET_ACTIVITY"),
      sendMessage("GET_TODOS")
    ]);
    if (greetRes.data) setGreeting(greetRes.data);
    if (settingsRes.data) {
      setSettings(settingsRes.data);
      setEnabled(settingsRes.data.extensionEnabled !== false);
    }
    setStats({
      score: activityRes.data?.productivityScore ?? 0,
      pending: (todosRes.data ?? []).filter((t) => !t.completed).length
    });
  };
  const toggleExtension = async () => {
    const newVal = !enabled;
    setEnabled(newVal);
    setState(newVal ? "idle" : "notification");
    await sendMessage("TOGGLE_EXTENSION", { enabled: newVal });
  };
  const openSidePanel = async () => {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab.windowId) {
      await chrome.sidePanel.open({ windowId: tab.windowId });
      window.close();
    }
  };
  const currentTime = (/* @__PURE__ */ new Date()).toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true
  });
  return /* @__PURE__ */ jsxRuntimeExports.jsxs(
    "div",
    {
      className: "w-[360px] min-h-[480px] bg-ai-personal-assistant-dark bg-grid flex flex-col",
      style: { fontFamily: "Inter, system-ui, sans-serif" },
      children: [
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "px-5 pt-5 pb-4 border-b border-ai-personal-assistant-border/20", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-4", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx(FloatingAvatar, { state, onClick: () => {
          }, size: "lg" }),
          /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex-1", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("h1", { className: "text-gradient text-lg font-bold leading-tight", children: "AI Personal Assistant" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-ai-personal-assistant-muted text-xs", children: "Chrome Extension" }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-ai-personal-assistant-text/60 text-[10px] mt-0.5", children: currentTime })
          ] }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "flex flex-col items-end gap-2", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center gap-1", children: [
            /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: `w-1.5 h-1.5 rounded-full ${enabled ? "bg-ai-personal-assistant-success animate-pulse" : "bg-red-500"}` }),
            /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `text-[10px] ${enabled ? "text-ai-personal-assistant-success" : "text-red-400"}`, children: enabled ? "Online" : "Off" })
          ] }) })
        ] }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs(
          "div",
          {
            className: "px-5 py-4 border-b border-ai-personal-assistant-border/15",
            style: { background: enabled ? "rgba(0,212,255,0.04)" : "rgba(239,68,68,0.06)" },
            children: [
              /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center justify-between", children: [
                /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-ai-personal-assistant-text text-sm font-semibold", children: "AI Personal Assistant" }),
                  /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-ai-personal-assistant-muted text-[10px] mt-0.5", children: enabled ? "Active on all pages — robot visible" : "Disabled — robot hidden on all pages" })
                ] }),
                /* @__PURE__ */ jsxRuntimeExports.jsxs(
                  motion.button,
                  {
                    onClick: toggleExtension,
                    whileTap: { scale: 0.92 },
                    className: "flex items-center gap-2 px-4 py-2 rounded-xl font-semibold text-sm transition-all",
                    style: {
                      background: enabled ? "linear-gradient(135deg, #10b981, #059669)" : "linear-gradient(135deg, #ef4444, #dc2626)",
                      color: "#fff",
                      boxShadow: enabled ? "0 0 16px #10b98155, 0 2px 8px #0006" : "0 0 16px #ef444455, 0 2px 8px #0006"
                    },
                    children: [
                      /* @__PURE__ */ jsxRuntimeExports.jsx(Power, { size: 15 }),
                      enabled ? "ON" : "OFF"
                    ]
                  }
                )
              ] }),
              /* @__PURE__ */ jsxRuntimeExports.jsx(
                "div",
                {
                  className: "mt-3 h-1.5 rounded-full overflow-hidden",
                  style: { background: "rgba(255,255,255,0.06)" },
                  children: /* @__PURE__ */ jsxRuntimeExports.jsx(
                    motion.div,
                    {
                      className: "h-full rounded-full",
                      animate: { width: enabled ? "100%" : "0%" },
                      transition: { duration: 0.4, ease: "easeInOut" },
                      style: {
                        background: "linear-gradient(90deg, #00d4ff, #10b981)"
                      }
                    }
                  )
                }
              )
            ]
          }
        ),
        greeting && enabled && /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "px-5 py-2.5 bg-ai-personal-assistant-primary/5 border-b border-ai-personal-assistant-border/10", children: /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-ai-personal-assistant-text text-xs leading-relaxed", children: greeting }) }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "grid grid-cols-3 gap-2 px-4 py-3", children: [
          { icon: "📊", label: "Productivity", value: `${stats.score}%` },
          { icon: "✅", label: "Pending", value: `${stats.pending} tasks` },
          { icon: "🏙️", label: "City", value: settings?.city ?? "Pune" }
        ].map((s) => /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "glass-card p-2.5 text-center", style: { opacity: enabled ? 1 : 0.45 }, children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "text-base", children: s.icon }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "text-ai-personal-assistant-text text-xs font-medium mt-0.5", children: s.value }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "text-ai-personal-assistant-muted text-[9px]", children: s.label })
        ] }, s.label)) }),
        /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "px-4 pb-3 space-y-2", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("p", { className: "text-ai-personal-assistant-muted text-[10px] uppercase tracking-wider", children: "Quick Actions" }),
          [
            { icon: ExternalLink, label: "Open Full Dashboard", action: openSidePanel, primary: true },
            { icon: Activity, label: "Today's Activity", action: () => sendMessage("CHAT_MESSAGE", { message: "Show my activity today" }), primary: false },
            { icon: Zap, label: "Start Focus Session", action: () => sendMessage("CHAT_MESSAGE", { message: "Start 25 minute focus session" }), primary: false }
          ].map((item) => {
            const Icon = item.icon;
            return /* @__PURE__ */ jsxRuntimeExports.jsxs(
              motion.button,
              {
                onClick: item.action,
                whileTap: { scale: 0.97 },
                disabled: !enabled && !item.primary,
                className: `w-full flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm transition-all ${item.primary ? "ai-personal-assistant-btn-primary" : "glass-card border border-ai-personal-assistant-border/30 text-ai-personal-assistant-text hover:border-ai-personal-assistant-primary/30 disabled:opacity-40"}`,
                children: [
                  /* @__PURE__ */ jsxRuntimeExports.jsx(Icon, { size: 15 }),
                  item.label
                ]
              },
              item.label
            );
          })
        ] }),
        /* @__PURE__ */ jsxRuntimeExports.jsx("div", { className: "mt-auto px-4 pb-4 pt-2 border-t border-ai-personal-assistant-border/10", children: /* @__PURE__ */ jsxRuntimeExports.jsxs("div", { className: "flex items-center justify-between text-[10px] text-ai-personal-assistant-muted", children: [
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { children: "AI Personal Assistant v1.0.0" }),
          /* @__PURE__ */ jsxRuntimeExports.jsx("span", { className: `text-[10px] font-mono ${enabled ? "text-ai-personal-assistant-success" : "text-red-400"}`, children: enabled ? "● ACTIVE" : "○ DISABLED" })
        ] }) })
      ]
    }
  );
}

client.createRoot(document.getElementById("root")).render(
  /* @__PURE__ */ jsxRuntimeExports.jsx(React.StrictMode, { children: /* @__PURE__ */ jsxRuntimeExports.jsx(Popup, {}) })
);
