// What the user sees while Claude works: a glowing frame, a label and a cursor. Drawn by the tool in its own
// sandbox, styled only through the CSSOM (a page's CSP can block <style>), never in the way of clicks.
export const OVERLAY = `(label, el, press, top) => {
  const now = Date.now();
  let o = globalThis.cizOverlay;
  if (!o || !o.host.isConnected) {
    const make = (parent, css) => { const d = document.createElement("div"); Object.assign(d.style, css); parent.append(d); return d; };
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    Object.assign(host.style, {all: "initial", position: "fixed", inset: "0", zIndex: "2147483647", pointerEvents: "none"});
    const root = host.attachShadow({mode: "closed"});
    o = globalThis.cizOverlay = {host, x: innerWidth / 2, y: innerHeight / 2};
    if (top) {
      const frame = make(root, {position: "absolute", inset: "0", border: "3px solid #e8743b", boxShadow: "inset 0 0 28px #e8743bcc", boxSizing: "border-box"});
      frame.animate([{opacity: 1}, {opacity: 0.45}, {opacity: 1}], {duration: 2200, iterations: Infinity});
      o.pill = make(root, {position: "absolute", bottom: "18px", left: "50%", transform: "translateX(-50%)", maxWidth: "80%", padding: "8px 16px",
        borderRadius: "999px", background: "#2b1a12", color: "#fff", font: "600 13px system-ui, sans-serif", whiteSpace: "nowrap", overflow: "hidden",
        textOverflow: "ellipsis", boxShadow: "0 2px 12px #0006"});
    }
    o.cursor = make(root, {position: "absolute", left: "0", top: "0", width: "26px", height: "26px", display: "none",
      transition: "transform 350ms cubic-bezier(.3,.7,.3,1)", filter: "drop-shadow(0 1px 2px #0008)"});
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    const arrow = document.createElementNS("http://www.w3.org/2000/svg", "path");
    for (const [k, v] of [["d", "M3 2l7 19 2.6-7.4L20 11z"], ["fill", "#e8743b"], ["stroke", "#fff"], ["stroke-width", "1.6"], ["stroke-linejoin", "round"]]) arrow.setAttribute(k, v);
    svg.append(arrow);
    o.cursor.append(svg);
    o.ring = make(root, {position: "absolute", left: "0", top: "0", width: "36px", height: "36px", margin: "-18px 0 0 -18px", borderRadius: "50%", border: "3px solid #e8743b", opacity: "0", boxSizing: "border-box"});
    document.documentElement.append(host);
  }
  o.host.style.display = "";
  if (o.pill) o.pill.textContent = "Claude " + label;
  if (el) {
    const r = el.getBoundingClientRect(), at = (x, y) => "translate(" + (x - 3) + "px," + (y - 2) + "px)";
    if (o.cursor.style.display) { o.cursor.style.transform = at(o.x, o.y); o.cursor.style.display = ""; o.cursor.getBoundingClientRect(); }
    o.x = r.left + r.width / 2; o.y = r.top + r.height / 2;
    o.cursor.style.transform = at(o.x, o.y);
    const t = "translate(" + o.x + "px," + o.y + "px) ";
    if (press) o.ring.animate([{opacity: 1, transform: t + "scale(.3)"}, {opacity: 0, transform: t + "scale(1.5)"}], {duration: 600, delay: 330});
  }
  o.until = now + 60000;
  clearTimeout(o.timer);
  o.timer = setTimeout(() => o.host.remove(), 60000); // if the tool dies, the frame doesn't stay
  return document.visibilityState === "visible";
}`;

export const OVERLAY_HIDE = `(remove) => {
  const o = globalThis.cizOverlay;
  if (!o) return;
  if (!remove) { o.host.style.display = "none"; return; }
  clearTimeout(o.timer);
  o.timer = setTimeout(() => o.host.remove(), 1200);
}`;
