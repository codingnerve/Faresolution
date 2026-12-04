import { Container } from "@/components/ui/Container";

/** The boundary below the shared layout for one order (see `../../loading.tsx`). It must never read data. */
export default function AdminOrderLoading() {
  return (
    <Container width="narrow" className="py-8 sm:py-12">
      <p role="status" className="type-body text-subtle">
        Loading demo order&hellip;
      </p>
    </Container>
  );
}
