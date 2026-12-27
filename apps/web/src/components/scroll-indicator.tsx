"use client";

import { useEffect, useRef } from "react";

// This measures only the viewport position. It never records reading history.
export function ScrollIndicator() {
  const bar = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const line = bar.current;
    const header = line?.closest("header");
    if (!line || !header) return;
    const root = document.documentElement;
    const pinned = matchMedia("(max-width: 1100px), (any-pointer: coarse)");
    let frame = 0;
    let raised = false;
    function update() {
      frame = 0;
      if (!line || !header) return;
      const y = Math.max(0, window.scrollY);
      const range = root.scrollHeight - root.clientHeight;
      const amount = range > 0 ? Math.min(1, y / range) : 0;
      if (raised !== y > 4) {
        raised = y > 4;
        header.toggleAttribute("data-scrolled", raised);
      }
      line.style.transform = "scaleX(" + amount + ")";
    }
    function schedule() {
      if (pinned.matches && !frame) frame = requestAnimationFrame(update);
    }
    function measure() {
      if (pinned.matches && header) {
        root.style.setProperty(
          "--eden-header-height",
          header.offsetHeight + "px",
        );
        schedule();
      } else {
        root.style.removeProperty("--eden-header-height");
      }
    }
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    observer.observe(document.body);
    pinned.addEventListener("change", measure);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", measure);
    measure();
    return () => {
      observer.disconnect();
      pinned.removeEventListener("change", measure);
      window.removeEventListener("resize", measure);
      window.removeEventListener("scroll", schedule);
      cancelAnimationFrame(frame);
      root.style.removeProperty("--eden-header-height");
    };
  }, []);

  useEffect(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)");
    const timers = new Map<HTMLElement, number>();
    function clear(target: HTMLElement) {
      clearTimeout(timers.get(target));
      timers.delete(target);
      delete target.dataset.edenPress;
      target.style.removeProperty("--tap-x");
      target.style.removeProperty("--tap-y");
    }
    function reset() {
      for (const target of timers.keys()) clear(target);
    }
    function feedback(event: MouseEvent) {
      if (
        event.button !== 0 ||
        !(event.target instanceof Element) ||
        reduced.matches ||
        document.documentElement.dataset.lowData === "true"
      )
        return;
      const target = event.target.closest<HTMLElement>(
        "button, a.button, .nav-link, .pillar, .hero-text-link, .login-tools > a",
      );
      if (
        !target ||
        target.matches(
          ":disabled, [aria-disabled=true], [aria-busy=true], .sidebar-scrim",
        ) ||
        target.closest("[inert]")
      )
        return;
      const rect = target.getBoundingClientRect();
      const point = (value: number, start: number, size: number) =>
        event.detail && size
          ? Math.min(100, Math.max(0, (100 * (value - start)) / size)) + "%"
          : "50%";
      target.style.setProperty(
        "--tap-x",
        point(event.clientX, rect.left, rect.width),
      );
      target.style.setProperty(
        "--tap-y",
        point(event.clientY, rect.top, rect.height),
      );
      // Alternate names to restart on a second tap without forcing layout.
      target.dataset.edenPress = target.dataset.edenPress === "a" ? "b" : "a";
      clearTimeout(timers.get(target));
      timers.set(
        target,
        window.setTimeout(() => clear(target), 450),
      );
    }
    document.addEventListener("click", feedback, true);
    document.addEventListener("eden:display", reset);
    reduced.addEventListener("change", reset);
    return () => {
      document.removeEventListener("click", feedback, true);
      document.removeEventListener("eden:display", reset);
      reduced.removeEventListener("change", reset);
      reset();
    };
  }, []);

  return <span aria-hidden="true" ref={bar} className="scroll-indicator" />;
}
