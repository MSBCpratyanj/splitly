import type { ReactNode } from "react";

/** Logged-out layout: an ink panel with a bill torn in two (desktop only), and the form. */
export default function AuthShell({ children }: { children: ReactNode }) {
  return (
    <div className="auth">
      <aside className="auth-side" aria-hidden="true">
        <div className="brand big">
          <img className="logo" src="/logo-tile.png" alt="" width="30" height="30" /> Splitly
        </div>
        <div>
          <h1>Split the bill, not the friendship.</h1>
          <p>Add what you spend with friends, housemates or on a trip. Splitly keeps a running tally of who owes whom.</p>
        </div>
        <div className="receipt-split">
          <div className="half">
            <div className="who">You</div>
            <div className="amt">₹333.34</div>
          </div>
          <div className="half">
            <div className="who">Your two friends</div>
            <div className="amt">₹666.66</div>
          </div>
        </div>
      </aside>
      <main className="auth-main">
        <div className="auth-card">
          <div className="brand big">
            <img className="logo" src="/logo-tile.png" alt="" width="30" height="30" /> Splitly
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
