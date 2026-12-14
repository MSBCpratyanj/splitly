import { GroupIcon } from "../icons";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import ActivityFeed from "../components/ActivityFeed";
import { Person } from "../components/Avatar";
import { BalanceTag, ConvertedLine, useAppData } from "../components/Layout";
import { formatMap, formatMoney } from "../money";
import type { Converted, CurrencyMap } from "../types";

interface Totals {
  you_are_owed: CurrencyMap;
  you_owe: CurrencyMap;
  default_currency: string;
  you_are_owed_converted: Converted | null;
  you_owe_converted: Converted | null;
}

/** One comparable number per side for the bar: the single currency, or the converted estimate. */
function sideValue(map: CurrencyMap, converted: Converted | null): { value: number; currency: string | null; estimated: boolean } {
  const entries = Object.entries(map);
  if (entries.length === 0) return { value: 0, currency: null, estimated: false };
  if (entries.length === 1) return { value: Number(entries[0][1]), currency: entries[0][0], estimated: false };
  if (converted?.amount != null) return { value: Number(converted.amount), currency: converted.currency, estimated: true };
  return { value: entries.reduce((a, [, v]) => a + Number(v), 0), currency: null, estimated: false };
}

/** The hero: what comes to you (jade) against what you owe (raspberry), meeting at a fulcrum. */
function Tally({ totals }: { totals: Totals | null }) {
  if (!totals) {
    return (
      <section className="tally" aria-busy="true">
        <p className="muted">Adding up your balances…</p>
      </section>
    );
  }
  const owed = sideValue(totals.you_are_owed, totals.you_are_owed_converted);
  const owe = sideValue(totals.you_owe, totals.you_owe_converted);
  const sum = owed.value + owe.value;
  const owedPct = sum > 0 ? (owed.value / sum) * 100 : 50;
  const comparable = owed.currency === owe.currency || owed.value === 0 || owe.value === 0;
  const cur = owed.currency ?? owe.currency;
  const net = owed.value - owe.value;

  return (
    <section className="tally" aria-label="Your balance">
      <div className="tally-sides">
        <div className="tally-side">
          <span className="tally-label">Owed to you</span>
          <span className={`tally-figure ${owed.value ? "pos" : "zero"}`}>
            {Object.keys(totals.you_are_owed).length ? formatMap(totals.you_are_owed) : "Nothing"}
          </span>
          <ConvertedLine converted={totals.you_are_owed_converted} label="in total" />
        </div>
        <div className="tally-side right">
          <span className="tally-label">You owe</span>
          <span className={`tally-figure ${owe.value ? "neg" : "zero"}`}>
            {Object.keys(totals.you_owe).length ? formatMap(totals.you_owe) : "Nothing"}
          </span>
          <ConvertedLine converted={totals.you_owe_converted} label="in total" />
        </div>
      </div>
      <div className="tally-bar" role="img"
           aria-label={sum > 0 ? `${Math.round(owedPct)}% of your open balance is owed to you` : "Nothing open"}>
        {sum > 0 && (
          <>
            <span className="seg owed" style={{ width: `${owedPct}%` }} />
            <span className="seg owe" style={{ width: `${100 - owedPct}%` }} />
            <span className="fulcrum" style={{ left: `${owedPct}%` }} />
          </>
        )}
      </div>
      <p className="tally-net">
        {sum === 0 ? (
          "You're settled up with everyone."
        ) : comparable && cur ? (
          <>
            Overall, {net >= 0 ? "you get back " : "you owe "}
            <strong className={net >= 0 ? "pos" : "neg"}>{formatMoney(Math.abs(net), cur)}</strong>
            {owed.estimated || owe.estimated ? " (estimated)" : ""}.
          </>
        ) : (
          "Balances are in different currencies, so there's no single total yet."
        )}
      </p>
    </section>
  );
}

export default function Dashboard() {
  const { friends, groups, version } = useAppData();
  const [totals, setTotals] = useState<Totals | null>(null);

  useEffect(() => {
    api<Totals>("/dashboard/").then(setTotals).catch(() => undefined);
  }, [version]);

  const owesYou = friends.filter((f) => Object.values(f.balance).some((v) => Number(v) > 0));
  const youOwe = friends.filter((f) => Object.values(f.balance).some((v) => Number(v) < 0));
  const empty = groups.length === 0 && friends.length === 0;

  return (
    <div className="page">
      <div className="page-head">
        <h1>Dashboard</h1>
      </div>

      <Tally totals={totals} />

      {empty ? (
        <div className="welcome">
          <img className="empty-art" src="/empty-groups.png" alt="" width="132" height="132" />
          <h2>Start with a group or a friend</h2>
          <p>Make a group for a trip, your flat or a couple, or add one friend. Add what you spend, and Splitly works out who owes whom.</p>
        </div>
      ) : (
        <div className="columns">
          <section>
            <h3>Owe you money</h3>
            <div className="sheet">
              {owesYou.length === 0 && <p className="empty-line">Nobody owes you right now.</p>}
              {owesYou.map((f) => (
                <Link key={f.id} to={`/friends/${f.id}`} className="person-row">
                  <Person id={f.id} name={f.name} url={f.avatar_url} />
                  <BalanceTag balance={f.balance} />
                </Link>
              ))}
            </div>
          </section>
          <section>
            <h3>You owe them</h3>
            <div className="sheet">
              {youOwe.length === 0 && <p className="empty-line">You don't owe anyone.</p>}
              {youOwe.map((f) => (
                <Link key={f.id} to={`/friends/${f.id}`} className="person-row">
                  <Person id={f.id} name={f.name} url={f.avatar_url} />
                  <BalanceTag balance={f.balance} />
                </Link>
              ))}
            </div>
          </section>
        </div>
      )}

      {groups.length > 0 && (
        <section>
          <h3>Your groups</h3>
          <div className="sheet">
            {groups.map((g) => (
              <Link key={g.id} to={`/groups/${g.id}`} className="person-row">
                <span className="person">
                  <span className="avatar" aria-hidden="true"><GroupIcon type={g.group_type} size={16} /></span>
                  <span>
                    <span className="name">{g.name}</span>
                    <span className="muted small block">{g.members.length} {g.members.length === 1 ? "person" : "people"}</span>
                  </span>
                </span>
                <BalanceTag balance={g.my_balance} owedText="you get back" />
              </Link>
            ))}
          </div>
        </section>
      )}

      {!empty && (
        <section>
          <h3>
            Recent activity
            <Link to="/activity" className="link">See all</Link>
          </h3>
          <ActivityFeed limit={5} version={version} />
        </section>
      )}
    </div>
  );
}
