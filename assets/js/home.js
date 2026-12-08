const partnerTrack = document.querySelector("#partner-track");

const partnerMarquee = document.querySelector(".partner-marquee");
const touchMarquee = window.matchMedia("(max-width: 800px) and (pointer: coarse)");
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

// On touch screens the marquee is a native horizontal scroller that auto-advances and loops.
if (partnerMarquee) {
    const PAUSE_AFTER_TOUCH_MS = 3000;
    let position = 0;
    let lastFrame = 0;
    let frameId = 0;
    let pausedUntil = 0;
    let touching = false;

    const cycleWidth = () => partnerTrack.scrollWidth / 2;

    function wrap() {
        const cycle = cycleWidth();
        if (!cycle) return;
        if (partnerMarquee.scrollLeft >= cycle * 1.5) partnerMarquee.scrollLeft -= cycle;
        else if (partnerMarquee.scrollLeft <= cycle * 0.5) partnerMarquee.scrollLeft += cycle;
        position = partnerMarquee.scrollLeft;
    }

    function holdAutoScroll() {
        pausedUntil = performance.now() + PAUSE_AFTER_TOUCH_MS;
    }

    function frame(now) {
        frameId = window.requestAnimationFrame(frame);
        const elapsed = Math.min(now - lastFrame, 50);
        lastFrame = now;
        const cycle = cycleWidth();
        if (touching || now < pausedUntil || document.hidden || !cycle ||
            partnerMarquee.contains(document.activeElement)) {
            position = partnerMarquee.scrollLeft;
            return;
        }
        position += cycle / 30000 * elapsed;
        partnerMarquee.scrollLeft = position;
        wrap();
    }

    function start() {
        if (frameId || !touchMarquee.matches) return;
        partnerMarquee.scrollLeft = cycleWidth();
        position = partnerMarquee.scrollLeft;
        lastFrame = performance.now();
        frameId = window.requestAnimationFrame(frame);
    }

    function stop() {
        window.cancelAnimationFrame(frameId);
        frameId = 0;
        partnerMarquee.scrollLeft = 0;
    }

    partnerMarquee.addEventListener("touchstart", () => {
        touching = true;
        holdAutoScroll();
    }, { passive: true });
    ["touchend", "touchcancel"].forEach(type => {
        partnerMarquee.addEventListener(type, () => {
            touching = false;
            holdAutoScroll();
        }, { passive: true });
    });
    partnerMarquee.addEventListener("scroll", () => {
        if (Math.abs(partnerMarquee.scrollLeft - position) > 2) {
            holdAutoScroll();
            wrap();
        }
    }, { passive: true });

    touchMarquee.addEventListener("change", event => {
        if (event.matches && !reducedMotion.matches) start();
        else stop();
    });
    reducedMotion.addEventListener("change", event => {
        if (event.matches) stop();
        else start();
    });

    if (!reducedMotion.matches) start();
}

document.addEventListener("DOMContentLoaded", function () {
    const heroVideo = document.querySelector(".hero-video");
    if (!heroVideo) return;

    heroVideo.playbackRate = 0.7;
    heroVideo.defaultPlaybackRate = 0.7;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const startVideo = () => {
        heroVideo.play().catch(error => console.warn("Hero video could not autoplay:", error));
    };

    if ("requestIdleCallback" in window) {
        window.requestIdleCallback(startVideo, { timeout: 2000 });
    } else {
        window.setTimeout(startVideo, 1000);
    }
});
