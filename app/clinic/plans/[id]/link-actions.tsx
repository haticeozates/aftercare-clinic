"use client";

import { useActionState, useState } from "react";
import { createLinkAction, rotateLinkAction, revokeLinkAction } from "@/lib/secure-links/actions";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { EmptyState, FeedbackMessage, SubmitButton } from "@/components/ui";

function maskTokenPrefix(prefix: string | null | undefined) {
  if (!prefix) {
    return "•••";
  }
  return `${prefix.slice(0, 3)}...`;
}

function CopyLinkButton({ link }: { link: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setState("copied");
    } catch {
      setState("failed");
    }
  }
  return (
    <>
      <button type="button" className="button secondary" onClick={copy}>
        Bağlantıyı kopyala
      </button>
      <span role="status" aria-live="polite" className="copy-status">
        {state === "copied" ? "Kopyalandı" : state === "failed" ? "Kopyalanamadı; bağlantıyı elle seçin." : ""}
      </span>
    </>
  );
}

export function LinkActions({
  planId,
  activeLink,
  canManage
}: {
  planId: string;
  activeLink: { id: string; tokenPrefix: string | null; expiresAt: string } | null;
  canManage: boolean;
}) {
  const [createState, createAction, createPending] = useActionState(createLinkAction, {});
  const [rotateState, rotateAction, rotatePending] = useActionState(rotateLinkAction, {});
  const [revokeState, revokeAction, revokePending] = useActionState(revokeLinkAction, {});
  // Track which action produced the most recent link so a stale result from an
  // earlier create/rotate never shadows a newer one (create → rotate → revoke → create).
  const [lastSource, setLastSource] = useState<"create" | "rotate" | null>(null);
  const runCreate = (formData: FormData) => {
    setLastSource("create");
    createAction(formData);
  };
  const runRotate = (formData: FormData) => {
    setLastSource("rotate");
    rotateAction(formData);
  };
  const runRevoke = (formData: FormData) => {
    setLastSource(null);
    revokeAction(formData);
  };

  if (!canManage) {
    return <FeedbackMessage tone="info">Bu plan için güvenli bağlantı oluşturulamaz.</FeedbackMessage>;
  }

  const oneTimeLink = createPending || rotatePending
    ? null
    : lastSource === "rotate"
      ? (rotateState.link ?? null)
      : lastSource === "create"
        ? (createState.link ?? null)
        : null;
  const revocableLinkId = activeLink?.id;
  const linkError = createState.error ?? rotateState.error ?? revokeState.error;

  return (
    <div className="panel stack">
      <h2>Güvenli bağlantı</h2>
      {activeLink ? (
        <p>
          Aktif bağlantı · {maskTokenPrefix(activeLink.tokenPrefix)} · Son tarih {activeLink.expiresAt}
        </p>
      ) : (
        <EmptyState title="Aktif bağlantı yok" description="Danışan portalına erişim için güvenli bağlantı oluşturun." />
      )}
      {revokeState.success && !activeLink ? <FeedbackMessage tone="success">Bağlantı iptal edildi.</FeedbackMessage> : null}
      {oneTimeLink && activeLink ? (
        <div className="stack">
          <p className="notice secure-link-value" data-testid="plain-secure-link" role="status" aria-live="polite">
            {oneTimeLink}
          </p>
          <p className="link-hint">Bu bağlantı yalnızca şimdi gösterilir. Danışana güvenli bir kanalla iletin; sayfa yenilenince tekrar görüntülenemez.</p>
          {oneTimeLink.startsWith("/") ? (
            <p className="link-hint">Uygulama adresi tanımlı olmadığı için yalnızca yol gösteriliyor; klinik adresinizin başına ekleyin.</p>
          ) : null}
          <div className="button-row">
            <CopyLinkButton link={oneTimeLink} />
          </div>
        </div>
      ) : null}
      {linkError ? <FeedbackMessage tone="error">{linkError}</FeedbackMessage> : null}
      <div className="button-row link-actions-row">
        <form action={runCreate}>
          <input type="hidden" name="planId" value={planId} />
          <SubmitButton pendingLabel="Oluşturuluyor...">Güvenli bağlantı oluştur</SubmitButton>
        </form>
        <ConfirmDialog
          triggerLabel="Bağlantıyı yenile"
          triggerClassName="button secondary"
          dialogTitle="Güvenli bağlantıyı yenile"
          dialogDescription="Yeni bağlantı oluşturulduğunda mevcut danışan bağlantısı geçersiz olur. Danışana yeni bağlantıyı ayrıca iletmeniz gerekir."
          confirmLabel="Evet, bağlantıyı yenile"
          formAction={runRotate}
          pending={rotatePending}
          error={rotateState.error}
          success={!rotatePending && lastSource === "rotate" && Boolean(rotateState.link)}
        >
          <input type="hidden" name="planId" value={planId} />
        </ConfirmDialog>
        {revocableLinkId ? (
          <ConfirmDialog
            triggerLabel="Bağlantıyı iptal et"
            triggerClassName="button secondary"
            dialogTitle="Güvenli bağlantıyı iptal et"
            dialogDescription="Bağlantı iptal edildiğinde danışan portalına erişim kapanır. Yeni erişim için bağlantı yeniden oluşturulmalıdır."
            confirmLabel="Evet, bağlantıyı iptal et"
            destructive
            formAction={runRevoke}
            pending={revokePending}
            error={revokeState.error}
            success={revokeState.success}
          >
            <input type="hidden" name="planId" value={planId} />
            <input type="hidden" name="linkId" value={revocableLinkId} />
          </ConfirmDialog>
        ) : null}
      </div>
    </div>
  );
}
