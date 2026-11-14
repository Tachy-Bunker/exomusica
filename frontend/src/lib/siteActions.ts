/** Where the Donate buttons go. Shared by the header, the mobile account sheet and {ui:donate} in articles. */
export const DONATE_URL = "https://paypal.me/tachybunker";

export function openDonate(): void {
  window.open(DONATE_URL, "_blank", "popup=1,width=460,height=640");
}
