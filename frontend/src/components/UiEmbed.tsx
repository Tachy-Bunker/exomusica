import { Link } from "react-router-dom";
import { NotificationWidget } from "./NotificationWidget";
import { useAuth } from "../lib/auth";
import { openDonate } from "../lib/siteActions";

const UI_NAMES = ["donate", "notifications", "account", "messages", "log", "members", "telemetry"] as const;

export function isUiName(name: string): name is (typeof UI_NAMES)[number] {
  return (UI_NAMES as readonly string[]).includes(name);
}

/** A live site control written into an article as {ui:name}: the same buttons the header and the account menu use. */
export function UiEmbed({ name }: { name: string }) {
  const { user } = useAuth();
  if (!isUiName(name)) return <>{`{ui:${name}}`}</>;
  switch (name) {
    case "donate":
      return (
        <button type="button" className="btn" onClick={() => openDonate()}>
          Donate
        </button>
      );
    case "notifications":
      return <NotificationWidget inline />;
    case "account":
      return user ? (
        <Link className="btn" to="/account">
          Account
        </Link>
      ) : (
        <Link className="btn" to="/login">
          Log in
        </Link>
      );
    case "messages":
      return (
        <Link className="btn" to="/pms">
          Private messages
        </Link>
      );
    case "log":
      return (
        <Link className="btn" to="/wiki">
          The Log
        </Link>
      );
    case "members":
      return (
        <Link className="btn" to="/members">
          Members
        </Link>
      );
    case "telemetry":
      return (
        <Link className="btn" to="/telemetry">
          Telemetry
        </Link>
      );
    default:
      return null;
  }
}
