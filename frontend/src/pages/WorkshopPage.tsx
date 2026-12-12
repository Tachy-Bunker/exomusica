import { useSearchParams } from "react-router-dom";
import { useDocumentTitle } from "../lib/useDocumentTitle";
import { pickCurrency, useCatalog, useMerchCurrency, useProducts } from "../lib/merch";
import { MerchCartIcon, MerchCurrencySelect, MerchFrame } from "../components/merch/MerchShell";
import { ShopCategories, ShopFooter } from "./merch/MerchPages";
import { ResourceShelves } from "../components/workshop/ResourceShelves";

/** The Workshop: the merch and the resources in one shop and one cart. The merch comes first, by category; the resources below it, by kind. */
export function WorkshopPage() {
  useDocumentTitle("Workshop");
  const [params] = useSearchParams();
  const { catalog, failed } = useCatalog();
  const items = useProducts();
  const cur = pickCurrency(catalog, useMerchCurrency((s) => s.code));
  const focusId = Number(params.get("item")) || null;
  return (
    <MerchFrame catalog={catalog} bar={false}>
      <section className="merch-hero" data-testid="workshop-page">
        <div className="merch-hero-row">
          <h1>Workshop</h1>
          <MerchCartIcon className="merch-hero-cart" />
        </div>
        <p className="merch-hero-sub">Merch and resources in one cart.</p>
        {catalog && <MerchCurrencySelect catalog={catalog} />}
      </section>
      {catalog ? <ShopCategories catalog={catalog} items={items} cur={cur} /> : <p className="home-dim" role="status">{failed ? "Couldn't load the shop. Reload to try again." : "Loading…"}</p>}
      <ResourceShelves cur={cur} focusId={focusId} />
      {catalog && <ShopFooter catalog={catalog} />}
    </MerchFrame>
  );
}
