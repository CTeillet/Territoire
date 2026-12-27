"use client";

import { useState } from "react";
import { textLink } from "@/components/shared/tones";

const MAX_ADDRESSES = 3;

/** Adresses d'un bâtiment, les premières seulement : une grande résidence en a des dizaines. */
export function HousingAddresses({ addresses }: { addresses: string[] }) {
  const [all, setAll] = useState(false);
  const hidden = addresses.length - MAX_ADDRESSES;
  return (
    <>
      {(all ? addresses : addresses.slice(0, MAX_ADDRESSES)).map(
        (address, index) => (
          <p key={index}>{address}</p>
        )
      )}
      {hidden > 0 && (
        <button
          type="button"
          className={textLink}
          aria-expanded={all}
          onClick={() => setAll((current) => !current)}
        >
          {all
            ? "Moins d'adresses"
            : `et ${hidden} ${hidden > 1 ? "autres adresses" : "autre adresse"}`}
        </button>
      )}
    </>
  );
}
