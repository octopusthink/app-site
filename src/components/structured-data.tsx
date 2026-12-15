/** Schema.org data (JSON-LD) for search engines. */
export const StructuredData = ({ data }: { data: object }) => (
  <script
    // biome-ignore lint/security/noDangerouslySetInnerHtml: JSON-LD has to be the script's raw text. Each `<` is escaped, so it can't close the script early.
    dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
    type="application/ld+json"
  />
);
