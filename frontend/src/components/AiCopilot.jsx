import { useEffect, useRef, useState } from "react";
import {
  Bot,
  ChevronDown,
  ChevronUp,
  Code2,
  Send,
  Sparkles,
  Table as TableIcon,
  X,
} from "lucide-react";
import api, { extractErrorMessage } from "../api/api";
import "./AiCopilot.css";

const SAMPLE_PROMPTS = [
  "Aaj ki total sale aur munafa?",
  "Top 5 udhaar wale customers",
  "Low stock alert list",
  "Vendor payables summary",
];

function AiCopilot() {
  const [isOpen, setIsOpen] = useState(false);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      role: "assistant",
      text: "Assalam-o-Alaikum! I am SmartRetail AI Copilot. Ask me anything about your sales, receivables, vendor payables, or stock in English or Roman Urdu.",
      data: [],
      sql: "",
    },
  ]);
  const [expandedDataIds, setExpandedDataIds] = useState({});
  const [expandedSqlIds, setExpandedSqlIds] = useState({});

  const messagesEndRef = useRef(null);

  useEffect(() => {
    const handleOpenEvent = () => setIsOpen(true);
    window.addEventListener("open-ai-copilot", handleOpenEvent);
    return () => window.removeEventListener("open-ai-copilot", handleOpenEvent);
  }, []);

  useEffect(() => {
    if (isOpen) {
      messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isOpen]);

  const submitQuestion = async (promptText) => {
    const trimmed = promptText.trim();
    if (!trimmed || loading) return;

    const userMsg = {
      id: `u-${Date.now()}`,
      role: "user",
      text: trimmed,
    };

    setMessages((prev) => [...prev, userMsg]);
    setQuestion("");
    setLoading(true);

    try {
      const res = await api.post("/ai/copilot", { question: trimmed });
      const msgId = `a-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        {
          id: msgId,
          role: "assistant",
          text: res.data.answer,
          data: Array.isArray(res.data.data) ? res.data.data : [],
          sql: res.data.sql_used || "",
        },
      ]);

      // Auto-expand data preview if rows are returned
      if (Array.isArray(res.data.data) && res.data.data.length > 0) {
        setExpandedDataIds((prev) => ({ ...prev, [msgId]: true }));
      }
    } catch (err) {
      const errMsg = extractErrorMessage(
        err,
        "Unable to process your question right now."
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          role: "error",
          text: errMsg,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const handleFormSubmit = (e) => {
    e.preventDefault();
    submitQuestion(question);
  };

  const toggleData = (id) => {
    setExpandedDataIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const toggleSql = (id) => {
    setExpandedSqlIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const formatCellValue = (val) => {
    if (val === null || val === undefined) return "-";
    if (typeof val === "object") return JSON.stringify(val);
    return String(val);
  };

  return (
    <>
      <button
        type="button"
        className="copilot-fab"
        onClick={() => setIsOpen(true)}
        aria-label="Open AI Business Copilot"
      >
        <Sparkles size={18} />
        <span>AI Business Copilot</span>
      </button>

      {isOpen && (
        <div
          className="copilot-backdrop"
          onClick={() => setIsOpen(false)}
          role="presentation"
        >
          <aside
            className="copilot-drawer"
            onClick={(e) => e.stopPropagation()}
            aria-label="AI Business Copilot Panel"
          >
            <header className="copilot-header">
              <div className="copilot-title-wrap">
                <div className="copilot-avatar">
                  <Bot size={20} />
                </div>
                <div>
                  <h3>AI Business Copilot</h3>
                  <p>English &amp; Roman Urdu Analytics</p>
                </div>
              </div>
              <button
                type="button"
                className="copilot-close-btn"
                onClick={() => setIsOpen(false)}
                aria-label="Close AI Copilot"
              >
                <X size={20} />
              </button>
            </header>

            <div className="copilot-chips">
              {SAMPLE_PROMPTS.map((chip) => (
                <button
                  key={chip}
                  type="button"
                  className="copilot-chip"
                  disabled={loading}
                  onClick={() => submitQuestion(chip)}
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="copilot-messages">
              {messages.map((msg) => (
                <div key={msg.id} className={`copilot-msg copilot-msg-${msg.role}`}>
                  <div className="copilot-bubble">{msg.text}</div>

                  {msg.role === "assistant" &&
                    (msg.data?.length > 0 || msg.sql) && (
                      <div className="copilot-tools-row">
                        {msg.data?.length > 0 && (
                          <button
                            type="button"
                            className="copilot-toggle-btn"
                            onClick={() => toggleData(msg.id)}
                          >
                            <TableIcon size={13} />
                            <span>Data ({msg.data.length} rows)</span>
                            {expandedDataIds[msg.id] ? (
                              <ChevronUp size={13} />
                            ) : (
                              <ChevronDown size={13} />
                            )}
                          </button>
                        )}

                        {msg.sql && (
                          <button
                            type="button"
                            className="copilot-toggle-btn"
                            onClick={() => toggleSql(msg.id)}
                          >
                            <Code2 size={13} />
                            <span>View Generated SQL</span>
                            {expandedSqlIds[msg.id] ? (
                              <ChevronUp size={13} />
                            ) : (
                              <ChevronDown size={13} />
                            )}
                          </button>
                        )}
                      </div>
                    )}

                  {msg.role === "assistant" &&
                    expandedSqlIds[msg.id] &&
                    msg.sql && (
                      <pre className="copilot-sql-box">{msg.sql}</pre>
                    )}

                  {msg.role === "assistant" &&
                    expandedDataIds[msg.id] &&
                    msg.data?.length > 0 && (
                      <div className="copilot-mini-table-wrap">
                        <table className="copilot-mini-table">
                          <thead>
                            <tr>
                              {Object.keys(msg.data[0]).map((col) => (
                                <th key={col}>{col}</th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {msg.data.slice(0, 15).map((row, idx) => (
                              <tr key={idx}>
                                {Object.keys(msg.data[0]).map((col) => (
                                  <td key={col}>{formatCellValue(row[col])}</td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                </div>
              ))}

              {loading && (
                <div className="copilot-msg copilot-msg-assistant">
                  <div className="copilot-bubble copilot-thinking">
                    <span className="copilot-dot" />
                    <span className="copilot-dot" />
                    <span className="copilot-dot" />
                    <span>Querying warehouse data...</span>
                  </div>
                </div>
              )}

              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleFormSubmit} className="copilot-input-bar">
              <input
                type="text"
                placeholder="Ask in English or Roman Urdu..."
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                disabled={loading}
              />
              <button
                type="submit"
                disabled={loading || !question.trim()}
                aria-label="Send question"
              >
                <Send size={16} />
              </button>
            </form>
          </aside>
        </div>
      )}
    </>
  );
}

export default AiCopilot;
