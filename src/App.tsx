import React, { useState, useEffect, useRef } from "react";
import {
  MessageSquare,
  Send,
  Sparkles,
  Wifi,
  WifiOff,
  Users,
  Shuffle,
  ShieldAlert,
  ArrowRight,
  UserPlus,
  Volume2,
  VolumeX,
} from "lucide-react";
import { motion, AnimatePresence } from "motion/react";
import { Message, ChatStatus } from "./types";

// Dynamic synthetics sound helper to provide rich acoustic actions
class SoundEffects {
  private static ctx: AudioContext | null = null;
  public static enabled = true;

  private static getContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      this.ctx = new (window.AudioContext ||
        (window as any).webkitAudioContext)();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  static playMatch() {
    if (!this.enabled) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc1.type = "sine";
      osc2.type = "sine";

      osc1.frequency.setValueAtTime(523.25, now); // C5
      osc1.frequency.exponentialRampToValueAtTime(783.99, now + 0.15); // G5

      osc2.frequency.setValueAtTime(659.25, now + 0.08); // E5
      osc2.frequency.exponentialRampToValueAtTime(1046.5, now + 0.25); // C6

      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(0.06, now + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.3);

      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc1.start(now);
      osc2.start(now + 0.08);

      osc1.stop(now + 0.35);
      osc2.stop(now + 0.35);
    } catch {
      // Audio context blocked by browser policies until interaction
    }
  }

  static playMessage() {
    if (!this.enabled) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(900, now);
      osc.frequency.exponentialRampToValueAtTime(480, now + 0.1);

      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(0.08, now + 0.02);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.15);
    } catch {}
  }

  static playDisconnect() {
    if (!this.enabled) return;
    try {
      const ctx = this.getContext();
      if (!ctx) return;
      const now = ctx.currentTime;

      const osc = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc.type = "triangle";
      osc.frequency.setValueAtTime(330, now);
      osc.frequency.linearRampToValueAtTime(220, now + 0.25);

      gainNode.gain.setValueAtTime(0, now);
      gainNode.gain.linearRampToValueAtTime(0.06, now + 0.05);
      gainNode.gain.exponentialRampToValueAtTime(0.0001, now + 0.25);

      osc.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc.start(now);
      osc.stop(now + 0.3);
    } catch {}
  }
}

export default function App() {
  const [chatStatus, setChatStatus] = useState<ChatStatus>("idle");
  const [serverConnected, setServerConnected] = useState<boolean>(false);
  const [onlineCount, setOnlineCount] = useState<number>(1);
  const [messages, setMessages] = useState<Message[]>([]);
  const [inputText, setInputText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);

  // Esc/Stop verification double check
  const [escapeConfirm, setEscapeConfirm] = useState(false);
  const escapeTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isLocallyTypingRef = useRef(false);
  const typingTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Sync sound settings with class helper
  useEffect(() => {
    SoundEffects.enabled = soundEnabled;
  }, [soundEnabled]);

  // Connect to backend WebSocket matching system
  useEffect(() => {
    let active = true;
    let timer: NodeJS.Timeout;

    function connect() {
      if (!active) return;
      const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
      const wsUrl = `${protocol}//${window.location.host}`;

      const socket = new WebSocket(wsUrl);
      wsRef.current = socket;

      socket.onopen = () => {
        if (!active) return;
        setServerConnected(true);
      };

      socket.onmessage = (event) => {
        if (!active) return;
        try {
          const data = JSON.parse(event.data);

          switch (data.type) {
            case "welcome":
              if (data.onlineCount) setOnlineCount(data.onlineCount);
              break;

            case "stats":
              if (data.onlineCount) setOnlineCount(data.onlineCount);
              break;

            case "status":
              setChatStatus(data.status);
              if (data.status === "matched") {
                setMessages([]);
                setEscapeConfirm(false);
                setIsTyping(false);
                SoundEffects.playMatch();
              } else if (data.status === "disconnected") {
                setEscapeConfirm(false);
                setIsTyping(false);
                SoundEffects.playDisconnect();
              } else if (data.status === "idle") {
                setEscapeConfirm(false);
                setIsTyping(false);
              }
              break;

            case "sys_msg":
              setMessages((prev) => [
                ...prev,
                {
                  id: "sys-" + Date.now() + Math.random(),
                  text: data.text,
                  sender: "system",
                  timestamp: Date.now(),
                },
              ]);
              break;

            case "message":
              setMessages((prev) => [
                ...prev,
                {
                  id: data.id,
                  text: data.text,
                  sender: data.sender,
                  timestamp: data.timestamp,
                },
              ]);
              if (data.sender === "stranger") {
                SoundEffects.playMessage();
              }
              setIsTyping(false);
              break;

            case "typing":
              setIsTyping(!!data.typing);
              break;
          }
        } catch (err) {
          console.error("Error processing websocket message", err);
        }
      };

      socket.onclose = () => {
        if (!active) return;
        setServerConnected(false);
        setChatStatus("idle");
        // Re-connection polling
        timer = setTimeout(connect, 3000);
      };

      socket.onerror = () => {
        // Handled automatically by socket logic close
      };
    }

    connect();

    return () => {
      active = false;
      if (wsRef.current) wsRef.current.close();
      clearTimeout(timer);
    };
  }, []);

  // Sync scroll to layout bottom
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  // Command handlers
  const handleStartChat = () => {
    if (!serverConnected || !wsRef.current) return;
    setMessages([]);
    wsRef.current.send(JSON.stringify({ type: "start" }));
  };

  const handleStopChat = () => {
    if (!wsRef.current) return;
    wsRef.current.send(JSON.stringify({ type: "leave" }));
    setEscapeConfirm(false);
  };

  const handleStopAction = () => {
    if (chatStatus === "matched") {
      if (escapeConfirm) {
        handleStopChat();
      } else {
        setEscapeConfirm(true);
        if (escapeTimeoutRef.current) clearTimeout(escapeTimeoutRef.current);
        escapeTimeoutRef.current = setTimeout(() => {
          setEscapeConfirm(false);
        }, 4000);
      }
    } else {
      handleStopChat();
    }
  };

  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!inputText.trim() || chatStatus !== "matched" || !wsRef.current) return;

    // Send text package
    wsRef.current.send(
      JSON.stringify({
        type: "message",
        text: inputText,
      }),
    );

    setInputText("");

    // Halt local typing status
    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
    isLocallyTypingRef.current = false;
    wsRef.current.send(JSON.stringify({ type: "typing", typing: false }));
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setInputText(e.target.value);

    if (chatStatus === "matched" && wsRef.current) {
      if (!isLocallyTypingRef.current) {
        isLocallyTypingRef.current = true;
        wsRef.current.send(JSON.stringify({ type: "typing", typing: true }));
      }

      if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
      typingTimerRef.current = setTimeout(() => {
        if (wsRef.current && isLocallyTypingRef.current) {
          isLocallyTypingRef.current = false;
          wsRef.current.send(JSON.stringify({ type: "typing", typing: false }));
        }
      }, 1500);
    }
  };

  // Keyboard Shortcuts (Esc double tap, Enter key searching)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // When inside text inputs, do not hijack normal typing keys except Escape
      if (e.key === "Escape") {
        if (chatStatus === "matched") {
          e.preventDefault();
          handleStopAction();
        } else if (chatStatus === "disconnected" || chatStatus === "idle") {
          e.preventDefault();
          handleStartChat();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [chatStatus, escapeConfirm, serverConnected]);

  return (
    <div className="flex flex-col h-screen w-full bg-slate-50 text-slate-900 select-none antialiased font-sans overflow-hidden">
      {/* Dynamic Navigation Header */}
      <header className="flex items-center justify-between px-6 py-4 bg-white border-b border-slate-100 flex-shrink-0 z-15 shadow-xs">
        <div className="flex items-center gap-2">
          {/* Logo Brand Accent */}
          <div className="h-9 w-9 bg-teal-500 rounded-xl flex items-center justify-center text-white font-black text-xl shadow-md shadow-teal-500/10">
            <Shuffle className="h-5 w-5" />
          </div>
          <span className="text-xl md:text-2xl font-bold font-display tracking-tight text-slate-800">
            ark<span className="text-teal-500">.chat</span>
          </span>
        </div>

        <div className="flex items-center gap-4">
          {/* Sound toggler */}
          <button
            onClick={() => setSoundEnabled(!soundEnabled)}
            className="p-1.5 rounded-lg border border-slate-100 text-slate-400 hover:text-slate-600 hover:bg-slate-50 transition-all"
            title={soundEnabled ? "Mute sounds" : "Unmute sounds"}
          >
            {soundEnabled ? (
              <Volume2 className="h-4 w-4 text-teal-600" />
            ) : (
              <VolumeX className="h-4 w-4" />
            )}
          </button>

          {/* Connected User Badge */}
          <div className="flex items-center bg-slate-100/80 px-3.5 py-1.5 rounded-full border border-slate-200/50 gap-2">
            {serverConnected ? (
              <>
                <span className="relative flex h-2 w-2">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-teal-400 opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2 w-2 bg-teal-500"></span>
                </span>
                <span className="text-xs font-semibold text-slate-600 flex items-center gap-1 font-display">
                  <Users className="h-3.5 w-3.5 text-slate-400" />
                  {onlineCount.toLocaleString()} {onlineCount === 1 ? "stranger" : "strangers"} online
                </span>
              </>
            ) : (
              <>
                <span className="h-2 w-2 rounded-full bg-red-400"></span>
                <span className="text-xs font-semibold text-red-500 font-display flex items-center gap-1">
                  <WifiOff className="h-3.5 w-3.5" />
                  Connecting...
                </span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Main Container Views */}
      <main className="flex-1 overflow-hidden relative">
        <AnimatePresence mode="wait">
          {/* Landing State Hero Container */}
          {chatStatus === "idle" && (
            <motion.div
              key="hero"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.3 }}
              className="h-full w-full flex items-center justify-center p-4 md:p-8"
            >
              <div className="max-w-2xl w-full text-center py-6 px-4">
                <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-teal-50 border border-teal-100/50 rounded-full text-teal-700 text-xs font-semibold mb-6">
                  <Sparkles className="h-3.5 w-3.5" /> Direct Random Pairing
                </div>

                <h1 className="text-4xl md:text-5xl font-extrabold tracking-tight font-display text-slate-900 leading-tight mb-4">
                  Talk to absolute strangers,{" "}
                  <span className="text-transparent bg-clip-text bg-gradient-to-r from-teal-500 to-emerald-500">
                    instantly.
                  </span>
                </h1>

                <p className="text-slate-500 text-base md:text-lg mb-10 max-w-lg mx-auto leading-relaxed">
                  ark.chat matches you with a random stranger. No logins, no accounts, and 100% anonymous. Introduce yourself and stay respectful.
                </p>

                {/* Main Action Trigger */}
                <button
                  id="btn-start"
                  onClick={handleStartChat}
                  disabled={!serverConnected}
                  className={`w-full max-w-sm py-4 px-8 rounded-2xl font-bold text-lg cursor-pointer flex items-center justify-center gap-2 shadow-lg transition-all transform hover:-translate-y-0.5 active:translate-y-0 ${
                    serverConnected
                      ? "bg-teal-500 hover:bg-teal-600 text-white shadow-teal-500/20"
                      : "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                  }`}
                >
                  <Shuffle className="h-5 w-5" />
                  Start Chatting
                  <ArrowRight className="h-5 w-5" />
                </button>

                <p className="text-xs text-slate-400 font-medium mt-4 font-display">
                  Tip: Press <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-200 rounded text-[10px] font-mono">Esc</kbd> anywhere to start or leave a conversation quickly.
                </p>

                {/* Features Highlights Grid */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-14 max-w-xl mx-auto border-t border-slate-200/60 pt-8 text-left">
                  <div className="p-4 rounded-xl hover:bg-slate-100/40 transition-colors">
                    <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-1.5 mb-1 bg-clip-text font-display">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-500"></span>
                      100% Anonymous
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Zero credentials or tracks. No data saved beyond matches.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl hover:bg-slate-100/40 transition-colors">
                    <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-1.5 mb-1 font-display">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-500"></span>
                      Instant Action
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Click start and speak instantly. Cancel or leave at any second.
                    </p>
                  </div>
                  <div className="p-4 rounded-xl hover:bg-slate-100/40 transition-colors">
                    <h3 className="font-semibold text-slate-800 text-sm flex items-center gap-1.5 mb-1 font-display">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-500"></span>
                      Clean & Swift
                    </h3>
                    <p className="text-xs text-slate-400 leading-relaxed">
                      Light responsive design designed for fast speeds and minimal data load.
                    </p>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {/* Searching Radar Loader State */}
          {chatStatus === "waiting" && (
            <motion.div
              key="searching"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full w-full flex flex-col items-center justify-center p-8 text-center"
            >
              {/* Radar pulse animation */}
              <div className="relative mb-8 flex items-center justify-center">
                <div className="absolute w-28 h-28 bg-teal-100 rounded-full animate-ping opacity-60"></div>
                <div className="absolute w-20 h-20 bg-teal-200 rounded-full animate-ping opacity-40"></div>
                <div className="relative h-16 w-16 bg-teal-500 rounded-full flex items-center justify-center text-white shadow-xl shadow-teal-500/20">
                  <Shuffle className="h-8 w-8 animate-spin duration-3000" />
                </div>
              </div>

              <h2 className="text-2xl font-bold font-display text-slate-800 mb-2">
                Searching for a Stranger...
              </h2>
              <p className="text-slate-400 text-sm max-w-xs mx-auto mb-8">
                Matching is near-instant. Hang tight as we hook you up with someone online.
              </p>

              <button
                onClick={handleStopChat}
                className="px-6 py-2.5 bg-white border border-slate-200 hover:border-slate-300 rounded-xl font-medium text-slate-600 hover:text-slate-800 cursor-pointer text-sm shadow-xs transition-all active:scale-95"
              >
                Cancel Search
              </button>
            </motion.div>
          )}

          {/* Active / Abandoned Chat Session pane */}
          {(chatStatus === "matched" || chatStatus === "disconnected") && (
            <motion.div
              key="chat_room"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="h-full w-full flex flex-col bg-slate-50"
            >
              {/* Current Pair session top information status header */}
              <div className="flex items-center justify-between px-6 py-3.5 bg-white border-b border-slate-100 flex-shrink-0">
                <div className="flex items-center gap-2">
                  <span className="font-semibold text-slate-800 font-display">
                    Stranger
                  </span>
                  {chatStatus === "matched" ? (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-teal-50 text-teal-700 border border-teal-100/50 text-xs rounded-md font-semibold">
                      <span className="h-1.5 w-1.5 rounded-full bg-teal-500"></span>
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-slate-100 text-slate-500 border border-slate-200 text-xs rounded-md font-semibold">
                      <span className="h-1.5 w-1.5 rounded-full bg-slate-400"></span>
                      Left chat
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-400 font-mono hidden md:block">
                  Ark Matching Session
                </div>
              </div>

              {/* Chat Flow Scroll Panel */}
              <div className="flex-1 overflow-y-auto px-4 py-6 md:p-6 space-y-4">
                <div className="max-w-3xl mx-auto space-y-4 min-h-full flex flex-col justify-end">
                  {messages.map((msg) => {
                    if (msg.sender === "system") {
                      return (
                        <div key={msg.id} className="flex justify-center my-3">
                          <span className="bg-amber-50 border border-amber-100 text-amber-800 px-3.5 py-1.5 text-xs font-mono font-medium rounded-xl inline-flex items-center gap-1.5 max-w-[85%] leading-relaxed shadow-xs">
                            <ShieldAlert className="h-3.5 w-3.5 text-amber-500 flex-shrink-0" />
                            {msg.text}
                          </span>
                        </div>
                      );
                    }

                    const isYou = msg.sender === "you";
                    return (
                      <div
                        key={msg.id}
                        className={`flex ${isYou ? "justify-end" : "justify-start"}`}
                      >
                        <div
                          className={`max-w-[80%] md:max-w-[70%] px-4 py-2.5 rounded-2xl text-[15px] leading-relaxed shadow-xs ${
                            isYou
                              ? "bg-teal-500 text-white rounded-br-xs font-medium"
                              : "bg-white border border-slate-200/60 text-slate-800 rounded-bl-xs"
                          }`}
                        >
                          <p className="whitespace-pre-wrap select-text">{msg.text}</p>
                          <span
                            className={`block text-[10px] text-right mt-1 opacity-70 font-mono`}
                          >
                            {new Date(msg.timestamp).toLocaleTimeString([], {
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {/* Partner typing state */}
                  {isTyping && (
                    <div className="flex justify-start">
                      <div className="bg-white border border-slate-200/60 px-4 py-3 rounded-2xl rounded-bl-xs flex items-center gap-1.5 text-slate-400 text-sm">
                        <span className="font-semibold text-slate-500 text-xs mr-1 font-display">
                          Stranger typing
                        </span>
                        <div className="flex items-center gap-1 h-2">
                          <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce delay-0"></span>
                          <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:0.2s]"></span>
                          <span className="w-1.5 h-1.5 bg-slate-400 rounded-full animate-bounce [animation-delay:0.4s]"></span>
                        </div>
                      </div>
                    </div>
                  )}

                  <div ref={messagesEndRef} />
                </div>
              </div>

              {/* Chat input controls foot bar */}
              <div className="bg-white border-t border-slate-100 p-4 md:p-5 flex-shrink-0">
                <div className="max-w-3xl mx-auto flex items-center gap-3">
                  {/* Cancel / Next Switch Button */}
                  {chatStatus === "matched" ? (
                    <button
                      onClick={handleStopAction}
                      className={`flex-shrink-0 h-12 px-5 md:px-7 rounded-xl font-bold font-display text-sm flex items-center justify-center transition-all ${
                        escapeConfirm
                          ? "bg-rose-500 hover:bg-rose-600 text-white shadow-md shadow-rose-500/10"
                          : "bg-slate-100 hover:bg-slate-200 text-slate-600 border border-slate-200/50"
                      }`}
                      title="Shortcut: Press Escape key twice"
                    >
                      {escapeConfirm ? "Really?" : "Stop"}
                    </button>
                  ) : (
                    <button
                      onClick={handleStartChat}
                      className="flex-shrink-0 h-12 px-5 md:px-7 rounded-xl font-bold font-display text-sm flex items-center justify-center bg-teal-500 text-white hover:bg-teal-600 shadow-md shadow-teal-500/10 gap-1.5"
                      title="Shortcut: Press Escape or Enter key"
                    >
                      <UserPlus className="h-4 w-4" />
                      New Chat
                    </button>
                  )}

                  {/* Typing input form area */}
                  <form
                    onSubmit={handleSendMessage}
                    className="flex-1 flex items-center relative"
                  >
                    <input
                      type="text"
                      value={inputText}
                      onChange={handleInputChange}
                      placeholder={
                        chatStatus === "matched"
                          ? "Type message... (Press Esc to disconnect)"
                          : "Stranger disconnected. Click New Chat or press Esc."
                      }
                      disabled={chatStatus !== "matched"}
                      className="w-full h-12 pl-4 pr-12 rounded-xl bg-slate-50 border border-slate-200 focus:bg-white focus:border-teal-500 focus:ring-1 focus:ring-teal-500 outline-none text-[15px] text-slate-800 disabled:opacity-60 transition-all select-text"
                    />

                    <button
                      type="submit"
                      disabled={!inputText.trim() || chatStatus !== "matched"}
                      className="absolute right-1.5 h-9 w-9 bg-teal-500 text-white rounded-lg flex items-center justify-center hover:bg-teal-600 transition-colors disabled:bg-slate-100 disabled:text-slate-300"
                    >
                      <Send className="h-4 w-4" />
                    </button>
                  </form>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}
