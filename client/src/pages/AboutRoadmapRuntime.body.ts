// @ts-nocheck
export function mountAboutRoadmap(pageRoot: ShadowRoot) {
      const controller = new AbortController(),
        signal = controller.signal;
      const styleRoot = pageRoot.host;
      const drawer = styleRoot.closest(".mobile-home__body");
      const pageEl = drawer ?? document.documentElement;
      const scrollTarget = drawer ?? window;
      const scrollTopEdge = () => drawer?.getBoundingClientRect().top ?? 0;

      const reduceRgbMotion = matchMedia("(prefers-reduced-motion: reduce)");
      function syncRgbOutlineMotion() {
        pageRoot.querySelectorAll(".hero-next, .hero-z-halo svg, .idea-title-outline, .founder-faq__questions svg").forEach((svg) => {
          if (reduceRgbMotion.matches) svg.pauseAnimations?.();
          else svg.unpauseAnimations?.();
        });
      }
      reduceRgbMotion.addEventListener("change", syncRgbOutlineMotion, { signal });
      syncRgbOutlineMotion();

      const roadmapStory = pageRoot.querySelector(".story"),
        roadmapChapters = [...roadmapStory.querySelectorAll(":scope > .chapter")],
        roadmapInsertionAnchor = roadmapChapters[0],
        crossingOneIndex = roadmapChapters.findIndex((chapter) => chapter.textContent.includes("CROSSING 01")),
        futureChapter = roadmapStory.querySelector(":scope > .future-convergence"),
        roadmapInsertionMarker = document.createComment("roadmap phases");
      roadmapInsertionAnchor.before(roadmapInsertionMarker);

      function isPhaseOpen(phase) {
        return phase.classList.contains("is-open");
      }
      function setPhaseOpen(phase, open) {
        phase.classList.toggle("is-open", open);
        phase.querySelector(".roadmap-phase__summary")?.setAttribute("aria-expanded", open ? "true" : "false");
      }
      function createRoadmapPhase(index, id, title, accent, nodes, open = false) {
        const phase = document.createElement("section"),
          summary = document.createElement("button"),
          content = document.createElement("div");
        phase.className = `roadmap-phase roadmap-phase--${id}`;
        phase.dataset.phase = id;
        phase.style.setProperty("--phase-accent", accent);
        summary.type = "button";
        summary.className = "roadmap-phase__summary";
        summary.setAttribute("aria-expanded", open ? "true" : "false");
        summary.innerHTML = `<span class="roadmap-phase__index">${String(index + 1).padStart(2, "0")}</span><span class="roadmap-phase__title">${title}</span><span class="roadmap-phase__state" aria-hidden="true"></span><span class="roadmap-phase__rails" aria-hidden="true"><i></i><i></i><i></i></span>`;
        content.className = "roadmap-phase__content";
        nodes.forEach((node) => content.append(node));
        phase.append(summary, content);
        setPhaseOpen(phase, open);
        summary.addEventListener("click", () => {
          setPhaseOpen(phase, !isPhaseOpen(phase));
          phase.dispatchEvent(new Event("toggle"));
        });
        return phase;
      }

      const completedPhase = createRoadmapPhase(0, "completed", "Completed", "var(--done)", roadmapChapters.slice(0, crossingOneIndex), true),
        nextPhase = createRoadmapPhase(1, "next", "What’s Next", "var(--system)", roadmapChapters.slice(crossingOneIndex)),
        possiblePhase = createRoadmapPhase(2, "possible", "What Can Be", "var(--cross)", [futureChapter]);
      roadmapInsertionMarker.replaceWith(completedPhase, nextPhase, possiblePhase);
      nextPhase.classList.add("is-teasing");
      possiblePhase.classList.add("is-teasing");

      const roadmapPhases = [completedPhase, nextPhase, possiblePhase],
        activatedPhases = new Set([0]);
      let lastRoadmapScrollY = pageEl.scrollTop,
        roadmapTransitionFrame = 0,
        sectionJump = 0,
        roadmapFinished = false,
        roadmapFinishArmed = false;

      // Let section links pass over the roadmap without expanding or
      // collapsing chapters under the target during a smooth scroll.
      function holdPhasesUntilIdle() {
        clearTimeout(sectionJump);
        sectionJump = window.setTimeout(() => { sectionJump = 0; }, 150);
      }

      function preservePhaseAnchor(anchor, mutate, targetTop = null) {
        const before = anchor.getBoundingClientRect().top;
        const desiredTop = targetTop ?? before;
        pageEl.style.overflowAnchor = "none";
        const previousScrollBehavior = pageEl.style.scrollBehavior;
        pageEl.style.scrollBehavior = "auto";
        mutate();
        requestAnimationFrame(() => {
          const after = anchor.getBoundingClientRect().top;
          pageEl.scrollTop += after - desiredTop;
          requestAnimationFrame(() => {
            pageEl.style.overflowAnchor = "";
            pageEl.style.scrollBehavior = previousScrollBehavior;
            window.dispatchEvent(new Event("resize"));
          });
        });
      }

      function activateRoadmapPhase(index) {
        if (activatedPhases.has(index)) return;
        activatedPhases.add(index);
        if (index === 2) roadmapFinishArmed = true;
        const phase = roadmapPhases[index],
          summary = phase.querySelector(".roadmap-phase__summary"),
          stickyTop = Number.parseFloat(getComputedStyle(summary).top) || 0;
        // Measure the section itself. A sticky button stays pinned while
        // the collapsed content above it changes the section's position.
        preservePhaseAnchor(phase, () => {
          roadmapPhases.forEach((item, itemIndex) => {
            setPhaseOpen(item, itemIndex === index);
            if (itemIndex <= index) item.classList.remove("is-teasing");
          });
        }, scrollTopEdge() + stickyTop);
      }

      function roadmapPhaseTriggerY() {
        const summary = completedPhase.querySelector(".roadmap-phase__summary"),
          stickyTop = Number.parseFloat(getComputedStyle(summary).top) || 0;
        return scrollTopEdge() + stickyTop + summary.getBoundingClientRect().height;
      }

      function syncRoadmapPhases() {
        if (roadmapTransitionFrame) return;
        roadmapTransitionFrame = requestAnimationFrame(() => {
          roadmapTransitionFrame = 0;
          const distance = pageEl.scrollTop - lastRoadmapScrollY;
          lastRoadmapScrollY = pageEl.scrollTop;
          if (sectionJump) return holdPhasesUntilIdle();
          if (distance <= 0) return;
          const triggerY = roadmapPhaseTriggerY();
          // A user coming from a quick link may already be past a phase.
          const crossed = (element) => {
            const top = element.getBoundingClientRect().top;
            return top <= triggerY && top + distance > triggerY;
          };
          if (!activatedPhases.has(1) && crossed(nextPhase)) {
            activateRoadmapPhase(1);
            return;
          }
          if (!activatedPhases.has(2) && crossed(possiblePhase)) {
            activateRoadmapPhase(2);
            return;
          }
          const techStack = pageRoot.querySelector("#tech-stack");
          if (roadmapFinishArmed && !roadmapFinished && crossed(techStack)) {
            roadmapFinished = true;
            preservePhaseAnchor(techStack, () => roadmapPhases.forEach((phase) => {
              setPhaseOpen(phase, false);
              phase.classList.remove("is-teasing");
            }));
          }
        });
      }
      scrollTarget.addEventListener("scroll", syncRoadmapPhases, { passive: true, signal });
      roadmapPhases.forEach((phase) => phase.addEventListener("toggle", () => {
        if (isPhaseOpen(phase)) phase.classList.remove("is-teasing");
        window.dispatchEvent(new Event("resize"));
      }, { signal }));
      const roadmapEndObserver = new IntersectionObserver((entries) => {
        entries.forEach((entry) => {
          if (sectionJump || !entry.isIntersecting || !roadmapFinishArmed || roadmapFinished || !activatedPhases.has(2)) return;
          if (entry.target.getBoundingClientRect().top > roadmapPhaseTriggerY()) return;
          roadmapFinished = true;
          preservePhaseAnchor(entry.target, () => roadmapPhases.forEach((phase) => {
            setPhaseOpen(phase, false);
            phase.classList.remove("is-teasing");
          }));
        });
      }, { threshold: .04 });
      roadmapEndObserver.observe(pageRoot.querySelector("#tech-stack"));

      // No page-level WebGL here: the single shared SiteWallpaper (circuit shader) is the background for this route.

      const story = pageRoot.querySelector(".story"),
        desktopRoutes = pageRoot.querySelector(".routes"),
        futureConvergence = pageRoot.querySelector(".future-convergence"),
        futureRouteRevealRect = pageRoot.querySelector("#future-route-reveal-rect"),
        futureProductRoute = pageRoot.querySelector("#future-route-product"),
        futureSystemRoute = pageRoot.querySelector("#future-route-system"),
        futureUnifiedRoute = pageRoot.querySelector("#future-route-unified"),
        futureConfetti = pageRoot.querySelector(".future-confetti"),
        stops = [...pageRoot.querySelectorAll(".stop")];
      let finalRouteY = 1000,
        finalConfettiFired = false;
      const mobileRoutes = pageRoot.querySelector("#mobile-routes"),
        mobileProductRoute = pageRoot.querySelector("#mobile-route-product"),
        mobileSystemRoute = pageRoot.querySelector("#mobile-route-system"),
        mobileRouteQuery = matchMedia("(max-width: 720px)");

      function mobileRoutePath(selector, railX, storyRect) {
        const points = [...pageRoot.querySelectorAll(selector)]
          .map((node) => {
            const rect = node.getBoundingClientRect();
            return {
              x: rect.left + rect.width / 2 - storyRect.left,
              y: rect.top + rect.height / 2 - storyRect.top,
              visible: rect.width > 0 && rect.height > 0,
            };
          })
          .filter((point) => point.visible && point.y >= 0 && point.y <= storyRect.height)
          .sort((a, b) => a.y - b.y);
        if (!points.length) return "";

        const laneHeads = pageRoot.querySelector(".lane-heads"),
          startY = laneHeads.offsetTop + laneHeads.offsetHeight;
        let d = `M ${railX} ${startY}`;
        points.forEach((point, index) => {
          const previousY = index ? points[index - 1].y : startY;
          const available = Math.max(12, point.y - previousY);
          const bend = Math.min(30, available * 0.22);
          d += ` L ${railX} ${point.y - bend}`;
          d += ` Q ${railX} ${point.y} ${point.x} ${point.y}`;
          d += ` Q ${railX} ${point.y} ${railX} ${point.y + bend}`;
        });
        const futureRect = futureConvergence.getBoundingClientRect(),
          futureY = futureRect.top - storyRect.top,
          lastY = points[points.length - 1].y,
          endY = futureRect.height > 0 && futureY > lastY
            ? Math.min(storyRect.height, futureY)
            : Math.min(storyRect.height, lastY + 32);
        d += ` L ${railX} ${endY}`;
        return d;
      }

      function sizeDesktopRoutes() {
        const counterHeight = pageRoot.querySelector(".analytics-counter").offsetHeight,
          routeTop = pageRoot.querySelector(".lane-heads").offsetTop + pageRoot.querySelector(".lane-heads").offsetHeight,
          storyRect = story.getBoundingClientRect(),
          futureRect = futureConvergence.getBoundingClientRect(),
          routeEnd = futureRect.height > 0 ? futureRect.top : possiblePhase.getBoundingClientRect().top,
          height = Math.max(0, routeEnd - storyRect.top - routeTop);
        styleRoot.style.setProperty("--counter-height", `${counterHeight}px`);
        styleRoot.style.setProperty("--routes-top", `${routeTop}px`);
        styleRoot.style.setProperty("--routes-height", `${height}px`);
      }

      function sizeFutureRoutes() {
        const futureRect = futureConvergence.getBoundingClientRect(),
          finalNode = futureConvergence.querySelector(".future-goal--final .future-goal__node"),
          finalNodeRect = finalNode.getBoundingClientRect();
        if (!futureRect.width || !futureRect.height) return;
        finalRouteY = Math.max(120, Math.min(1000, ((finalNodeRect.top + finalNodeRect.height / 2 - futureRect.top) / futureRect.height) * 1000));
        if (mobileRouteQuery.matches) {
          const storyRect = story.getBoundingClientRect();
          const scale = 900 / futureRect.width;
          const productStart = Math.max(0, (storyRect.left + 18 - futureRect.left) * scale);
          const systemStart = Math.max(0, (storyRect.left + 42 - futureRect.left) * scale);
          futureProductRoute.setAttribute("d", `M ${productStart} 0 C ${productStart} 34 440 66 440 90 V${finalRouteY}`);
          futureSystemRoute.setAttribute("d", `M ${systemStart} 0 C ${systemStart} 34 460 66 460 90 V${finalRouteY}`);
          futureUnifiedRoute.setAttribute("d", `M450 90 V${finalRouteY}`);
          return;
        }
        futureProductRoute.setAttribute("d", `M450 0 C450 34 440 62 440 96 V${finalRouteY}`);
        futureSystemRoute.setAttribute("d", `M450 0 C450 34 460 62 460 96 V${finalRouteY}`);
        futureUnifiedRoute.setAttribute("d", `M450 96 V${finalRouteY}`);
      }

      function fireFinalConfetti() {
        futureConvergence.querySelector(".future-goal--final").classList.add("confetti-fired");
        if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
        const node = futureConvergence.querySelector(".future-goal--final .future-goal__node"),
          rect = node.getBoundingClientRect(),
          ratio = Math.min(2, devicePixelRatio || 1),
          ctx = futureConfetti.getContext("2d"),
          colors = ["#ff2d5e", "#ff9500", "#FFDD00", "#2BFF00", "#00ffff", "#3a6bff", "#a855f7", "#ff2db2"];
        futureConfetti.width = innerWidth * ratio;
        futureConfetti.height = innerHeight * ratio;
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        const particles = Array.from({ length: innerWidth < 600 ? 54 : 82 }, (_, index) => {
          const angle = Math.random() * Math.PI * 2,
            speed = 3.2 + Math.random() * 6.2;
          return {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed - 2.2,
            gravity: .11 + Math.random() * .07,
            drag: .982,
            life: 58 + Math.random() * 34,
            age: 0,
            size: 3 + Math.random() * 5,
            color: colors[index % colors.length],
            spin: Math.random() * Math.PI,
            spinSpeed: (Math.random() - .5) * .28,
          };
        });
        function frame() {
          ctx.clearRect(0, 0, innerWidth, innerHeight);
          let alive = false;
          particles.forEach((particle) => {
            if (particle.age++ >= particle.life) return;
            alive = true;
            particle.vx *= particle.drag;
            particle.vy = particle.vy * particle.drag + particle.gravity;
            particle.x += particle.vx;
            particle.y += particle.vy;
            particle.spin += particle.spinSpeed;
            ctx.save();
            ctx.globalAlpha = Math.min(1, (particle.life - particle.age) / 18);
            ctx.translate(particle.x, particle.y);
            ctx.rotate(particle.spin);
            ctx.fillStyle = particle.color;
            ctx.fillRect(-particle.size / 2, -particle.size / 4, particle.size, particle.size / 2);
            ctx.restore();
          });
          if (alive) requestAnimationFrame(frame);
          else ctx.clearRect(0, 0, innerWidth, innerHeight);
        }
        requestAnimationFrame(frame);
      }

      function drawMobileRoutes() {
        if (!mobileRouteQuery.matches) return;
        const storyRect = story.getBoundingClientRect();
        mobileRoutes.setAttribute(
          "viewBox",
          `0 0 ${storyRect.width} ${storyRect.height}`,
        );
        mobileProductRoute.setAttribute(
          "d",
          mobileRoutePath(".stop.product .node", 18, storyRect),
        );
        mobileSystemRoute.setAttribute(
          "d",
          mobileRoutePath(".stop.system .node", 42, storyRect),
        );
      }
      function setMobileRouteProgress(path, revealY) {
        if (!mobileRouteQuery.matches || !path.getAttribute("d")) return;
        const length = path.getTotalLength();
        if (!length) return;
        let low = 0,
          high = length;
        for (let index = 0; index < 18; index += 1) {
          const middle = (low + high) / 2;
          if (path.getPointAtLength(middle).y < revealY) low = middle;
          else high = middle;
        }
        path.style.setProperty(
          "--route-progress",
          Math.max(0, Math.min(1, high / length)).toFixed(5),
        );
      }
      pageRoot.querySelectorAll(".stop .brand-mark, .stop .brand-rail img")
        .forEach((logo) => (logo.alt = ""));
      function update() {
        const r = story.getBoundingClientRect(),
          desktopRect = desktopRoutes.getBoundingClientRect(),
          routeHeight = Math.max(1, mobileRouteQuery.matches
            ? r.height
            : desktopRect.height),
          revealLine = scrollTopEdge() + pageEl.clientHeight * 0.58,
          travel = Math.max(0, Math.min(routeHeight, revealLine - (mobileRouteQuery.matches ? r.top : desktopRect.top)));
        styleRoot.style.setProperty("--progress", (travel / routeHeight).toFixed(4));
        setMobileRouteProgress(mobileProductRoute, travel);
        setMobileRouteProgress(mobileSystemRoute, travel);
        const futureRect = futureConvergence.getBoundingClientRect();
        if (!futureRect.height) return;
        const futureTravel = Math.max(
            0,
            Math.min(futureRect.height, revealLine - futureRect.top),
          );
        styleRoot.style.setProperty(
          "--future-progress",
          (futureTravel / futureRect.height).toFixed(4),
        );
        const futureRevealY = (futureTravel / futureRect.height) * 1000,
          cappedRevealY = Math.min(finalRouteY, futureRevealY);
        futureRouteRevealRect.setAttribute("height", String(cappedRevealY));
        if (futureRevealY >= finalRouteY - 1 && !finalConfettiFired) {
          finalConfettiFired = true;
          fireFinalConfetti();
        } else if (futureRevealY < finalRouteY - 80) {
          finalConfettiFired = false;
          futureConvergence.querySelector(".future-goal--final").classList.remove("confetti-fired");
        }
      }
      scrollTarget.addEventListener("scroll", update, { passive: true, signal });
      window.addEventListener("resize", () => {
        sizeDesktopRoutes();
        drawMobileRoutes();
        sizeFutureRoutes();
        update();
      }, { signal });
      sizeDesktopRoutes();
      sizeFutureRoutes();
      const roadmapResizeObserver = new ResizeObserver(() => {
        sizeDesktopRoutes();
        drawMobileRoutes();
        sizeFutureRoutes();
        update();
      });
      roadmapResizeObserver.observe(story);
      mobileRouteQuery.addEventListener("change", drawMobileRoutes, { signal });
      drawMobileRoutes();
      update();
      const o = new IntersectionObserver(
        (es) =>
          es.forEach((e) => {
            if (!e.isIntersecting) return;
            e.target.classList.add("is-seen");
            o.unobserve(e.target);
          }),
        { threshold: 0.15 },
      );
      stops.forEach((s) => o.observe(s));
      const futureGoals = [...pageRoot.querySelectorAll(".future-goal")];
      const futureGoalObserver = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            entry.target.classList.toggle("is-current", entry.isIntersecting);
          });
        },
        { rootMargin: "-42% 0px -42% 0px", threshold: 0 },
      );
      futureGoals.forEach((goal) => futureGoalObserver.observe(goal));
      pageRoot.querySelectorAll(".open").forEach((b, index) => {
        const detail = b.closest(".stop").querySelector(".detail"),
          detailId = `roadmap-detail-${index + 1}`;
        detail.id = detailId;
        detail.setAttribute("aria-hidden", "true");
        detail.inert = true;
        b.setAttribute("aria-expanded", "false");
        b.setAttribute("aria-controls", detailId);
        b.addEventListener("click", () => {
          const s = b.closest(".stop"),
            v = s.classList.toggle("is-open");
          b.setAttribute("aria-expanded", v);
          detail.setAttribute("aria-hidden", String(!v));
          detail.inert = !v;
          b.textContent = b.textContent.replace(v ? "+" : "−", v ? "−" : "+");
          requestAnimationFrame(drawMobileRoutes);
        }, { signal });
      });
      const analyticsTotalNodes = [...pageRoot.querySelectorAll("[data-analytics-total]")],
        analyticsLiveLabel = pageRoot.querySelector(".analytics-counter__live");
      function animateAnalyticsTotal(node, value) {
        const start = Number(node.dataset.value || value),
          startedAt = performance.now(),
          duration = 700;
        node.dataset.value = String(value);
        function tick(now) {
          const progress = Math.min(1, (now - startedAt) / duration),
            eased = 1 - Math.pow(1 - progress, 3),
            current = Math.round(start + (value - start) * eased);
          node.textContent = current.toLocaleString();
          if (progress < 1) requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      }
      async function refreshAnalyticsTotals() {
        if (location.protocol === "file:") {
          analyticsLiveLabel.textContent = "GA4 + Zaylist · latest verified";
          return;
        }
        try {
          const response = await fetch("/api/analytics/totals", { headers: { Accept: "application/json" } });
          if (!response.ok) throw new Error(`Analytics totals ${response.status}`);
          const totals = await response.json();
          analyticsTotalNodes.forEach((node) => {
            const value = Number(totals[node.dataset.analyticsTotal]);
            if (Number.isFinite(value)) animateAnalyticsTotal(node, value);
          });
          analyticsLiveLabel.textContent = "GA4 + Zaylist · updated live";
        } catch {
          analyticsLiveLabel.textContent = "GA4 + Zaylist · latest verified";
        }
      }
      analyticsTotalNodes.forEach((node) => {
        node.dataset.value = node.textContent.replace(/,/g, "");
      });
      refreshAnalyticsTotals();
      const analyticsInterval = location.protocol !== "file:"
        ? window.setInterval(refreshAnalyticsTotals, 5 * 60_000)
        : 0;
      const ideaForm = pageRoot.querySelector(".idea-form"),
        ideaStatus = pageRoot.querySelector(".idea-status"),
        ideaFrame = pageRoot.querySelector(".idea-frame");
      let ideaPending = false;
      ideaForm.addEventListener("submit", () => {
        ideaPending = true;
        ideaStatus.textContent = "Sending your idea…";
      }, { signal });
      ideaFrame.addEventListener("load", () => {
        if (!ideaPending) return;
        ideaPending = false;
        ideaStatus.textContent = "Idea submitted for private review.";
        ideaForm.reset();
      }, { signal });
      const founderContactToggle = pageRoot.querySelector("[data-founder-contact-toggle]"),
        founderContactForm = pageRoot.querySelector(".founder-contact-form"),
        founderContactStatus = founderContactForm.querySelector(".idea-status"),
        founderContactFrame = pageRoot.querySelector('iframe[name="collab-response"]');
      let founderContactPending = false;
      founderContactToggle.addEventListener("click", () => {
        const isOpen = founderContactForm.classList.toggle("is-open");
        founderContactToggle.setAttribute("aria-expanded", String(isOpen));
        if (isOpen) founderContactForm.querySelector("input:not([type=hidden])").focus();
      }, { signal });
      founderContactForm.addEventListener("submit", () => {
        founderContactPending = true;
        founderContactStatus.textContent = "Sending to Tucker…";
      }, { signal });
      founderContactFrame.addEventListener("load", () => {
        if (!founderContactPending) return;
        founderContactPending = false;
        founderContactStatus.textContent = "Sent directly to Tucker’s inbox.";
        founderContactForm.reset();
      }, { signal });
      pageRoot.querySelector("[data-message-tucker]").addEventListener("click", async (event) => {
        if (location.protocol === "file:") return;
        event.preventDefault();
        try {
          const authResponse = await fetch("/api/auth/me", { credentials: "include" });
          location.href = authResponse.ok
            ? "/u/tucker_pdmax"
            : "/?auth=register&from=message-tucker";
        } catch {
          location.href = "/u/tucker_pdmax";
        }
      }, { signal });
    

      pageRoot.querySelectorAll('.quick-nav a[href^="#"]').forEach((link) => {
        link.addEventListener("click", (event) => {
          const target = pageRoot.querySelector(link.getAttribute("href"));
          if (!target) return;
          event.preventDefault();
          const owningPhase = target.closest(".roadmap-phase");
          if (owningPhase) setPhaseOpen(owningPhase, true);
          // scrollIntoView can also scroll the fixed shell and displace the
          // lip and world slider. Move only the actual content viewport.
          const summary = owningPhase?.querySelector(".roadmap-phase__summary");
          const offset = (parseFloat(getComputedStyle(target).scrollMarginTop) || 0) + (summary?.offsetHeight ?? 0);
          holdPhasesUntilIdle();
          pageEl.scrollTo({
            top: pageEl.scrollTop + target.getBoundingClientRect().top - scrollTopEdge() - offset,
            behavior: reduceRgbMotion.matches ? "instant" : "smooth",
          });
        }, { signal });
      });

      return () => {
        controller.abort();
        clearTimeout(sectionJump);
        cancelAnimationFrame(roadmapTransitionFrame);
        roadmapResizeObserver.disconnect();
        o.disconnect();
        futureGoalObserver.disconnect();
        roadmapEndObserver.disconnect();
        if (analyticsInterval) window.clearInterval(analyticsInterval);
      };
}
