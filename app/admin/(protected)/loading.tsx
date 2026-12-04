import { Container } from "@/components/ui/Container";

/**
 * Every admin page waits for the request (its own session check). This is the
 * boundary below the shared layout that lets a navigation show something at
 * once; without it `next dev` reports a blocking route. It covers this folder's
 * page only: a nested route needs a `loading.tsx` of its own. It must never
 * read data.
 */
export default function AdminLoading() {
  return (
    <Container className="py-8 sm:py-12">
      <p role="status" className="type-body text-subtle">
        Loading demo admin&hellip;
      </p>
    </Container>
  );
}
