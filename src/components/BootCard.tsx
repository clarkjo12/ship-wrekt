import { useLayoutEffect } from "react";
import logo from "@/assets/ship-wrekt-logo.png";

/** Name card drawn before the sea, the ships, or the physics world are downloaded. */
export function BootCard() {
  useLayoutEffect(() => {
    const word = document.getElementById("ship-word");
    const code = document.getElementById("ship-code");
    if (word instanceof HTMLInputElement && window.__word) word.value = window.__word;
    if (code instanceof HTMLInputElement && window.__code) code.value = window.__code;
  }, []);

  return (
    <div className="overlay">
      <div className="scrim">
        <section className="panel">
          <div className="title-mark">
            <div className="title-group">
              <div className="title-slot">
                <h1 className="title">
                  <img className="title-logo" src={logo} alt="Ship-Wrekt" />
                </h1>
              </div>
              <svg className="title-squiggle" viewBox="0 0 410 44" preserveAspectRatio="none" aria-hidden="true" strokeLinecap="round" strokeLinejoin="round">
                <path
                  d="M 9.6 8 L 18.6 10.1 L 28.4 11.4 L 37.7 11.4 L 48.5 11.5 L 56.7 10.5 L 67.7 8.7 L 74.4 7.9 L 86.2 8.4 L 96.1 9 L 102.7 8.5 L 109.5 8.2 L 117.3 7.2 L 126.4 5.4 L 137.5 4.1 L 147.5 3.4 L 157.7 2.9 L 165.7 2.7 L 177.7 3.7 L 188.1 5.3 L 195.8 6 L 202.7 6 L 211.4 6.6 L 220.1 7.7 L 231.2 9.5 L 238.9 9.5 L 248 10.3 L 256.6 11.8 L 266.6 11.7 L 274.6 12 L 282.9 11.1 L 293.6 11.4 L 301.4 10.6 L 308.3 9 L 315.7 8.5 L 324.7 8.2 L 335.2 7.2 L 345.3 5.7 L 354.1 3.8 L 362.1 2 L 373 2 L 384.4 1.6 L 393 0.9 L 403.1 1.4"
                  fill="none"
                  stroke="#dcdde1"
                  strokeWidth="3.2"
                />
                <path
                  d="M 9.6 17.6 L 18.6 19.7 L 28.4 21 L 37.7 21 L 48.5 21.1 L 56.7 20.1 L 67.7 18.3 L 74.4 17.5 L 86.2 18 L 96.1 18.6 L 102.7 18.1 L 109.5 17.8 L 117.3 16.8 L 126.4 15 L 137.5 13.7 L 147.5 13 L 157.7 12.5 L 165.7 12.3 L 177.7 13.3 L 188.1 14.9 L 195.8 15.6 L 202.7 15.6 L 211.4 16.2 L 220.1 17.3 L 231.2 19.1 L 238.9 19.1 L 248 19.9 L 256.6 21.4 L 266.6 21.3 L 274.6 21.6 L 282.9 20.7 L 293.6 21 L 301.4 20.2 L 308.3 18.6 L 315.7 18.1 L 324.7 17.8 L 335.2 16.8 L 345.3 15.3 L 354.1 13.4 L 362.1 11.6 L 373 11.6 L 384.4 11.2 L 393 10.5 L 403.1 11"
                  fill="none"
                  stroke="#dcdde1"
                  strokeWidth="3.2"
                />
                <path
                  d="M 9.6 27.2 L 18.6 29.3 L 28.4 30.6 L 37.7 30.6 L 48.5 30.7 L 56.7 29.7 L 67.7 27.9 L 74.4 27.1 L 86.2 27.6 L 96.1 28.2 L 102.7 27.7 L 109.5 27.4 L 117.3 26.4 L 126.4 24.6 L 137.5 23.3 L 147.5 22.6 L 157.7 22.1 L 165.7 21.9 L 177.7 22.9 L 188.1 24.5 L 195.8 25.2 L 202.7 25.2 L 211.4 25.8 L 220.1 26.9 L 231.2 28.7 L 238.9 28.7 L 248 29.5 L 256.6 31 L 266.6 30.9 L 274.6 31.2 L 282.9 30.3 L 293.6 30.6 L 301.4 29.8 L 308.3 28.2 L 315.7 27.7 L 324.7 27.4 L 335.2 26.4 L 345.3 24.9 L 354.1 23 L 362.1 21.2 L 373 21.2 L 384.4 20.8 L 393 20.1 L 403.1 20.6"
                  fill="none"
                  stroke="#dcdde1"
                  strokeWidth="3.2"
                />
              </svg>
            </div>
          </div>
          <div className="name-block">
            <label className="field-label name-label-word" htmlFor="ship-word">
              Custom ship name
            </label>
            <span className="name-label-dash" aria-hidden="true">
              -
            </span>
            <div className="name-side">
              <label className="field-label name-label-code" htmlFor="ship-code">
                CVN
              </label>
            </div>
            <input
              id="ship-word"
              className="field name-word"
              defaultValue=""
              maxLength={12}
              autoComplete="off"
              spellCheck={false}
              suppressHydrationWarning
              onChange={(event) => {
                const word = event.target.value.replace(/-/g, "").slice(0, 12);
                event.target.value = word;
                window.__word = word;
              }}
            />
            <span className="name-dash" aria-hidden="true">
              -
            </span>
            <div className="name-side">
              <input
                id="ship-code"
                className="field name-code"
                defaultValue=""
                maxLength={3}
                autoComplete="off"
                spellCheck={false}
                suppressHydrationWarning
                onChange={(event) => {
                  const code = event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 3);
                  event.target.value = code;
                  window.__code = code;
                }}
              />
              <div className="name-roll-slot">
                <button type="button" className="btn btn-ghost name-roll">
                  Random
                </button>
              </div>
            </div>
          </div>
          <div className="load-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={0}>
            <span className="load-fill" suppressHydrationWarning />
            <span className="load-label" suppressHydrationWarning>
              Loading.. 0%
            </span>
            <span className="load-label load-label-ink" suppressHydrationWarning>
              Loading.. 0%
            </span>
          </div>
          <p className="legend legend-inline">
            W = Ahead · S = Astern · A = Left · D = Right · J = Anti-Air · K = Mine · L = Boost · I = Torpedo or jet brake · Space = Launch
          </p>
        </section>
      </div>
    </div>
  );
}
