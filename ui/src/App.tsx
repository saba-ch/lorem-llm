import { useEffect, useState } from "react";

const knobs = [
  { name: "speed", meaning: "Tokens per second of a streamed reply", min: 1, max: 500, step: 1 },
  { name: "length", meaning: "Words in a text reply", min: 1, max: 1000, step: 1 },
  { name: "delay", meaning: "Milliseconds before the reply starts", min: 0, max: 5000, step: 50 },
  { name: "tools", meaning: "How often a reply is a tool call when the request has tools", min: 0, max: 1, step: 0.05 },
  { name: "errors", meaning: "How often a request fails: a 429, a 500 or a stream cut halfway", min: 0, max: 1, step: 0.05 },
] as const;

export default function App() {
  const [config, setConfig] = useState<Record<(typeof knobs)[number]["name"], number>>();

  useEffect(() => {
    fetch("/config")
      .then((response) => response.json())
      .then(setConfig);
  }, []);

  if (!config) return null;

  return (
    <main>
      {knobs.map((knob) => (
        <label key={knob.name}>
          <strong>{knob.name}</strong>
          <output>{config[knob.name]}</output>
          <small>{knob.meaning}</small>
          <input
            type="range"
            min={knob.min}
            max={knob.max}
            step={knob.step}
            value={config[knob.name]}
            onChange={(event) => {
              const next = { ...config, [knob.name]: Number(event.target.value) };
              setConfig(next);
              fetch("/config", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(next),
              });
            }}
          />
        </label>
      ))}
    </main>
  );
}
