import { useId, useLayoutEffect, useRef, useState } from "react";
import type { FoodResource, FoodType } from "@shared/foodResources";
import { Check, LocateFixed, MessageCircle } from "lucide-react";
import "./FoodPickup.css";

type Visit = { place: FoodResource; zip: string; type: FoodType; stale: boolean };

// A provider listing is not a reservation or an offer of pickup. Ask about
// availability and access without inferring them from hours or distance.
export function FoodPickup({ place, zip, type, stale }: Visit) {
  const panel = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const label = useId();
  const [questions, setQuestions] = useState(false);
  const phone = place.phone?.replace(/[^\d+]/g, "");
  const provider = [place.website, place.sourceUrl].find((url) => url && /^https?:\/\//i.test(url));
  const food = type === "meals" ? "a meal" : type === "produce" ? "produce" : "groceries";
  useLayoutEffect(() => {
    if (!panel.current?.open) return;
    panel.current.scrollTop = 0;
    heading.current?.focus({ preventScroll: true });
  }, [questions]);
  if (type === "snap") return null;
  return (
    <>
      <button
        type="button"
        className="needz-visit nz-food-fill"
        aria-haspopup="dialog"
        onClick={() => {
          panel.current?.showModal();
          if (panel.current) panel.current.scrollTop = 0;
          heading.current?.focus({ preventScroll: true });
        }}
      >
        Check pickup details
      </button>
      <dialog
        ref={panel}
        className="needz-pickup"
        data-needz={questions ? "U117" : "U116"}
        aria-labelledby={label}
        onClose={() => setQuestions(false)}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation();
          if (questions) {
            event.preventDefault();
            setQuestions(false);
          }
        }}
      >
        <div className="needz-pickup__body">
          <div>
            <span className="nz-food-tag">{questions ? place.name : "Food / Listed service"}</span>
            <h3 ref={heading} tabIndex={-1} id={label}>
              {questions ? "Before pickup" : place.name}
            </h3>
          </div>
          {stale && <p role="status">Earlier results. Check with the provider before traveling.</p>}
          {questions ? (
            <>
              <div className="nz-visit-intro">
                <img src="/brand/needz/food.png" width={48} height={56} alt="" />
                <div><h4>Questions to ask</h4><p>{place.name}</p></div>
              </div>
              <ul>
                <li><MessageCircle size={16} aria-hidden />Can I pick up {food} today?</li>
                <li><MessageCircle size={16} aria-hidden />What should I bring?</li>
                <li><MessageCircle size={16} aria-hidden />Which entrance should I use?</li>
              </ul>
            </>
          ) : (
            <>
              <div className="nz-visit-intro">
                <div>
                  <span className="nz-food-tag">Listed hours</span>
                  {place.hours.length ? (
                    place.hours.map((row, index) => <p key={index} className="nz-visit-hours">{row}</p>)
                  ) : (
                    <p>Hours aren’t listed.</p>
                  )}
                  <p>{place.distance ? place.distance + " from " + zip : "Near " + zip}</p>
                </div>
                <img src="/brand/needz/food.png" width={64} height={74} alt="" />
              </div>
              {place.address && <p>{place.address}</p>}
              <div className="nz-visit-prompt">
                <LocateFixed size={20} aria-hidden />
                <div><h4>Public entrance</h4><p>Ask which entrance to use for pickup.</p></div>
              </div>
              <div className="nz-visit-prompt">
                <Check size={20} aria-hidden />
                <div>
                  <h4>What to bring</h4>
                  <p>{type === "meals" ? "Ask the provider what you’ll need." : "Bring a bag if you have one."}</p>
                </div>
              </div>
              {place.notes && (type === "meals" || place.notes.trim().toLowerCase() !== "bring a bag if you have one.") && (
                <div><h4>Provider notes</h4><p>{place.notes}</p></div>
              )}
              {place.serviceArea && <div><h4>Service area</h4><p>{place.serviceArea}</p></div>}
              <p>Confirm hours and pickup availability before heading out.</p>
            </>
          )}
          {questions ? (
            <button className="needz-visit nz-food-fill" type="button" onClick={() => setQuestions(false)}>
              {type === "groceries" ? "Back to pantry" : "Back to details"}
            </button>
          ) : (
            <button className="needz-visit nz-food-fill" type="button" onClick={() => setQuestions(true)}>
              Prepare for pickup
            </button>
          )}
          {phone && (
            <a className="needz-visit" href={"tel:" + phone}>
              Call {place.phone}
            </a>
          )}
          {provider && (
            <a className="needz-visit" href={provider} target="_blank" rel="noopener noreferrer">
              Provider details
            </a>
          )}
          <button className="needz-visit" type="button" onClick={() => panel.current?.close()}>
            Back to results
          </button>
        </div>
      </dialog>
    </>
  );
}

export function BeforeCalling() {
  return (
    <details className="needz-prep">
      <summary>Before you call</summary>
      <p>Published hours can change. Ask before making a trip.</p>
      <ul>
        <li>Are you accepting new visitors today?</li>
        <li>Which entrance should I use?</li>
        <li>What should I bring?</li>
      </ul>
    </details>
  );
}
