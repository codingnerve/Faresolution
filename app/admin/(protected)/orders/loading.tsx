import { Container } from "@/components/ui/Container";

/** The boundary below the shared layout for the order list (see `../loading.tsx`). It must never read data. */
export default function AdminOrdersLoading() {
  return (
    <Container className="py-8 sm:py-12">
      <p role="status" className="type-body text-subtle">
        Loading demo orders&hellip;
      </p>
    </Container>
  );
}
