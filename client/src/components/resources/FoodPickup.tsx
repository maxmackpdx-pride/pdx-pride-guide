import { useId, useLayoutEffect, useRef, useState } from "react";
import type { FoodResource, FoodType } from "@shared/foodResources";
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
        className="needz-visit"
        aria-haspopup="dialog"
        onClick={() => {
          panel.current?.showModal();
          heading.current?.focus({ preventScroll: true });
        }}
      >
        Check pickup details
      </button>
      <dialog
        ref={panel}
        className="needz-pickup"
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
          <h3 ref={heading} tabIndex={-1} id={label}>
            {questions ? "Before pickup" : place.name}
          </h3>
          {stale && <p role="status">Earlier results. Check with the provider before traveling.</p>}
          {questions ? (
            <>
              <p>Questions to ask {place.name}</p>
              <ul>
                <li>Can I pick up {food} today?</li>
                <li>What should I bring?</li>
                <li>Which entrance should I use?</li>
              </ul>
            </>
          ) : (
            <>
              <p>{place.distance ? place.distance + " from " + zip : "Near " + zip}</p>
              {place.address && <p>{place.address}</p>}
              <div>
                <h4>Listed hours</h4>
                {place.hours.length ? (
                  place.hours.map((row, index) => <p key={index}>{row}</p>)
                ) : (
                  <p>Hours aren’t listed.</p>
                )}
              </div>
              {place.notes && <p>{place.notes}</p>}
              {place.serviceArea && (
                <div>
                  <h4>Service area</h4>
                  <p>{place.serviceArea}</p>
                </div>
              )}
              <div>
                <h4>Public entrance</h4>
                <p>Ask which entrance to use for pickup.</p>
              </div>
              <div>
                <h4>What to bring</h4>
                <p>Bring a bag if you have one.</p>
              </div>
              <p>Confirm hours and pickup availability before heading out.</p>
            </>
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
          {questions ? (
            <button className="needz-visit" type="button" onClick={() => setQuestions(false)}>
              {type === "groceries" ? "Back to pantry" : "Back to details"}
            </button>
          ) : (
            <button className="needz-visit" type="button" onClick={() => setQuestions(true)}>
              Prepare for pickup
            </button>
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
