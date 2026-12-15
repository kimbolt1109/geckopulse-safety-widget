import { CoinGeckoBadge } from "@/features/attribution/CoinGeckoBadge";
import { TokenAuditPanel } from "@/features/token-audit/TokenAuditPanel";

export function App() {
  return (
    <div className="shell">
      <TokenAuditPanel />
      <footer className="footer">
        <p>
          GeckoPulse Mini scores a Solana mint against market, holder, and Token-2022 permissions
          before you sign a swap. Receipts are written as Memo v2 text; nothing is swapped or
          transferred.
        </p>
        <CoinGeckoBadge />
      </footer>
    </div>
  );
}
