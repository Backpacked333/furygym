"use client";

import { useEffect, useRef } from "react";

/** On a screen too narrow for the whole week, starts the week at today instead of at Monday. */
export function ScrollToToday() {
  const marker = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const day = marker.current?.parentElement;
    const scroller = day?.closest<HTMLElement>("[data-week]");
    if (day && scroller) scroller.scrollLeft += day.getBoundingClientRect().left - scroller.getBoundingClientRect().left - 16;
  }, []);
  return <span ref={marker} hidden />;
}
