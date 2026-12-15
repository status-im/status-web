import { type ReactNode, useEffect, useState } from 'react'

import { Button } from '@status-im/components'
import { CloseIcon } from '@status-im/icons/20'
import {
  type HardwareSignRequest,
  HardwareSignScreen,
  PasswordModal,
} from '@status-im/wallet/components'
import { type Hex, hexToBytes } from 'viem'
import { formatEther } from 'viem/utils'

import {
  getPendingApproval,
  type PendingApproval,
  setApprovalResult,
} from '../../data/approval'
import { connectAccount } from '../../data/dapp-permissions'
import { useActivationDelay } from '../../hooks/use-activation-delay'
import { getChainByHex, toChainId } from '../../lib/chains'
import { checkHardwareSignature } from '../../lib/hardware-signature'
import {
  personalMessageBytes,
  personalMessageText,
} from '../../lib/personal-message'
import { signedDomainFields } from '../../lib/rpc/typed-data'
import { apiClient } from '../../providers/api-client'
import { clip, flattenTypedData, MAX_VALUE_LENGTH } from './typed-data-rows'

function truncateAddress(address: string): string {
  return `${address.slice(0, 6)}...${address.slice(-3)}`
}

function compactOrigin(origin: string): string {
  if (origin.length <= 56) return origin
  return `${origin.slice(0, 35)}…${origin.slice(-18)}`
}

export function ApprovalPage() {
  const [approval, setApproval] = useState<PendingApproval | null>(null)
  const [phase, setPhase] = useState<'loading' | 'ready' | 'unavailable'>(
    'loading',
  )
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isSessionActive, setIsSessionActive] = useState(false)
  const [isUnlocking, setIsUnlocking] = useState(false)
  const [isHardwareSigning, setIsHardwareSigning] = useState(false)
  const [isOriginExpanded, setIsOriginExpanded] = useState(false)

  // Approve stays inert briefly after the request (or the window) becomes
  // visible, so clicks started on the dApp page cannot land on it.
  const isConfirmActive = useActivationDelay(
    phase === 'ready' &&
      (isSessionActive || approval?.walletType === 'hardware-qr'),
  )

  useEffect(() => {
    let cancelled = false

    const load = async () => {
      // Both reads are guarded. Neither used to be, and either rejecting left
      // the popup rendering null forever -- an empty white window with no way
      // out. A cold service worker rejecting the first port message is enough
      // to trigger it, which is why it looked intermittent.
      const [pending, session] = await Promise.all([
        getPendingApproval().catch(() => null),
        apiClient.session.status.query().catch(() => ({ isUnlocked: false })),
      ])

      if (cancelled) return
      setApproval(pending)
      setIsSessionActive(session.isUnlocked)
      setPhase(pending ? 'ready' : 'unavailable')
    }

    void load()
    return () => {
      cancelled = true
    }
  }, [])

  if (phase === 'loading') {
    return null
  }

  // The request is gone: expired, already answered, or dropped when the worker
  // restarted. Say so rather than showing an empty window.
  if (phase === 'unavailable' || !approval) {
    return (
      <div
        data-customisation="blue"
        className="flex h-screen flex-col items-center justify-center gap-3 bg-white-100 p-6 text-center"
      >
        <p className="text-15 font-semibold text-neutral-100">
          Request no longer available
        </p>
        <p className="text-13 text-neutral-50">
          It expired or was already answered. Try connecting again from the
          site.
        </p>
        <Button variant="grey" onPress={() => window.close()}>
          Close
        </Button>
      </div>
    )
  }

  const isHardwareWallet = approval.walletType === 'hardware-qr'
  const hardwareSignRequest = isHardwareWallet
    ? toHardwareSignRequest(approval)
    : null

  const needsPassword = !isSessionActive && !isHardwareWallet

  const handlePasswordConfirm = async (password: string) => {
    setIsUnlocking(true)
    try {
      await apiClient.session.unlock.mutate({ password })
      setIsSessionActive(true)
    } catch {
      throw new Error('Invalid password')
    } finally {
      setIsUnlocking(false)
    }
  }

  const handlePasswordCancel = (open: boolean) => {
    if (!open) {
      setApprovalResult({ id: approval.id, approved: false })
      window.close()
    }
  }

  const view = getApprovalView(approval)

  const respond = async (approved: boolean) => {
    if (!approval || isSubmitting) return
    setIsSubmitting(true)

    // Persist the grant here rather than leaving it to the service worker.
    // The worker resumes only once this window closes, and MV3 may terminate
    // it at exactly that point -- losing the grant while the dApp had already
    // been told it was connected, so every later load prompts again.
    //
    // `connectAccount`, not `grantPermission`: a record written without the
    // approved account would later adopt whichever account the wallet happens
    // to have selected.
    if (approved && approval.type === 'eth_requestAccounts') {
      await connectAccount(approval.origin, approval.address)
    }

    await setApprovalResult({
      id: approval.id,
      approved,
    })
    window.close()
  }

  const handleConfirm = () => {
    if (!isConfirmActive) return
    if (hardwareSignRequest) {
      setIsHardwareSigning(true)
      return
    }
    respond(true)
  }

  const handleHardwareSignature = async (signature: string) => {
    if (isSubmitting) return
    setIsSubmitting(true)
    await setApprovalResult({ id: approval.id, approved: true, signature })
    window.close()
  }

  if (isHardwareSigning && hardwareSignRequest) {
    return (
      <div
        data-customisation="blue"
        className="flex h-screen flex-col bg-white-100 p-4"
      >
        <HardwareSignScreen
          request={hardwareSignRequest}
          address={approval.address}
          sourceFingerprint={
            'sourceFingerprint' in approval
              ? approval.sourceFingerprint
              : undefined
          }
          derivationPath={
            'derivationPath' in approval ? approval.derivationPath : undefined
          }
          origin={approval.origin}
          checkSignature={signature =>
            checkHardwareSignature(
              hardwareSignRequest,
              approval.address,
              signature,
            )
          }
          onSignature={handleHardwareSignature}
          onCancel={() => respond(false)}
        />
      </div>
    )
  }

  return (
    <div
      data-customisation="blue"
      className="flex h-screen flex-col bg-white-100 p-4"
    >
      <PasswordModal
        open={needsPassword}
        onOpenChange={handlePasswordCancel}
        onConfirm={handlePasswordConfirm}
        isLoading={isUnlocking}
        title="Unlock wallet"
        description="Enter your password to continue"
        buttonLabel="Unlock"
      />

      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-27 font-semibold text-neutral-100">{view.title}</h1>
        <Button
          icon={<CloseIcon />}
          aria-label="Close"
          variant="outline"
          size="32"
          onPress={() => respond(false)}
        />
      </div>

      <p className="mb-2 text-13 font-medium text-neutral-50">
        Requesting site
      </p>
      <div className="mb-4 rounded-16 border border-neutral-10 p-3">
        <div className="flex items-center gap-3">
          <img
            src={approval.favicon}
            alt=""
            className="size-8 rounded-full"
            onError={e => {
              ;(e.target as HTMLImageElement).style.display = 'none'
            }}
          />
          <div className="min-w-0 flex-1">
            <p className="break-all text-15 font-semibold text-neutral-100">
              {new URL(approval.origin).host}
            </p>
            <p className="text-13 text-neutral-50">
              Site name (provided by site): <bdi>{approval.title}</bdi>
            </p>
          </div>
        </div>
        <p className="mt-2 break-all border-t border-neutral-10 pt-2 text-13 text-neutral-50">
          {isOriginExpanded ? approval.origin : compactOrigin(approval.origin)}
        </p>
        {approval.origin.length > 56 && (
          <button
            type="button"
            className="mt-2 text-11 font-medium text-customisation-blue-50 hover:underline"
            aria-expanded={isOriginExpanded}
            onClick={() => setIsOriginExpanded(!isOriginExpanded)}
          >
            {isOriginExpanded ? 'Hide full origin' : 'Show full origin'}
          </button>
        )}
      </div>

      {/* Scrolls so long request details cannot push Decline off the popup. */}
      <div className="min-h-0 flex-1 overflow-y-auto">{view.content}</div>

      <div className="mt-auto grid grid-cols-2 gap-3 py-3">
        <Button
          variant="grey"
          onPress={() => respond(false)}
          disabled={isSubmitting}
        >
          Decline
        </Button>
        <Button
          variant="primary"
          onPress={handleConfirm}
          disabled={isSubmitting || !isConfirmActive}
        >
          {view.confirmLabel}
        </Button>
      </div>
    </div>
  )
}

/** What the device signs, or null for a request that only needs the user's yes. */
function toHardwareSignRequest(
  approval: PendingApproval,
): HardwareSignRequest | null {
  switch (approval.type) {
    case 'personal_sign':
      return {
        kind: 'personalMessage',
        message: personalMessageBytes(approval.message),
      }
    case 'eth_signTypedData_v4':
      return { kind: 'typedData', typedData: approval.typedData }
    case 'eth_sendTransaction':
      return approval.serializedUnsignedTx
        ? {
            kind: 'transaction',
            serializedTx: hexToBytes(approval.serializedUnsignedTx as Hex),
            chainId: toChainId(approval.chainId),
          }
        : null
    case 'eth_requestAccounts':
      return null
  }
}

/**
 * One place where a request type decides what the popup says and shows.
 * Returns rendered content rather than a component reference so each case
 * keeps the narrowing the switch gave it.
 */
function getApprovalView(approval: PendingApproval): {
  title: string
  confirmLabel: string
  content: ReactNode
} {
  switch (approval.type) {
    case 'personal_sign':
      return {
        title: 'Sign message',
        confirmLabel: 'Sign',
        content: <SignContent approval={approval} />,
      }

    case 'eth_signTypedData_v4':
      return {
        title: 'Sign typed data',
        confirmLabel: 'Sign',
        content: <TypedDataContent approval={approval} />,
      }

    case 'eth_sendTransaction':
      return {
        title: 'Confirm transaction',
        confirmLabel: 'Confirm',
        content: <TransactionContent approval={approval} />,
      }

    case 'eth_requestAccounts':
      return {
        title: 'Connect dApp',
        confirmLabel: 'Connect',
        content: <ConnectContent approval={approval} />,
      }
  }
}

function AccountInfo({ address, name }: { address: string; name: string }) {
  return (
    <>
      <p className="mb-2 text-13 font-medium text-neutral-50">Account</p>
      <div className="mb-4 rounded-16 border border-neutral-10 p-3">
        <div className="flex items-center gap-3">
          <span className="flex size-8 items-center justify-center rounded-full bg-customisation-50/20">
            🍑
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-15 font-semibold text-neutral-100">{name}</p>
            <p className="text-13 text-neutral-50">
              {truncateAddress(address)}
            </p>
          </div>
        </div>
      </div>
    </>
  )
}

function NetworkInfo({ chainId }: { chainId: string }) {
  const chain = getChainByHex(chainId)
  const icon = chain?.icon

  return (
    <>
      <p className="mb-2 text-13 font-medium text-neutral-50">Network</p>
      <div className="mb-4 rounded-16 border border-neutral-10 p-3">
        <div className="flex items-center gap-2">
          {icon ? (
            <img src={icon} alt="" className="size-8 rounded-full" />
          ) : (
            <span className="flex size-8 items-center justify-center rounded-full bg-neutral-20 text-11 font-medium text-neutral-50">
              ?
            </span>
          )}
          <p className="text-15 font-semibold text-neutral-100">
            {chain?.name ?? `Chain ${toChainId(chainId)}`}
          </p>
        </div>
      </div>
    </>
  )
}

function ConnectContent({ approval }: { approval: PendingApproval }) {
  return (
    <>
      <AccountInfo address={approval.address} name={approval.accountName} />
      <NetworkInfo chainId={approval.chainId} />
      <div className="flex flex-col gap-2 rounded-16 border border-neutral-10 bg-neutral-2.5 px-4 py-3">
        <p className="text-13 text-neutral-50">dApp will be able to:</p>
        <ul className="list-disc gap-0.5 pl-4 text-13 text-neutral-100 marker:text-neutral-40">
          <li>Check your account balance and activity</li>
          <li>Request transactions and message signing</li>
        </ul>
      </div>
    </>
  )
}

function TypedDataContent({
  approval,
}: {
  approval: Extract<PendingApproval, { type: 'eth_signTypedData_v4' }>
}) {
  let payload: Record<string, unknown> | null = null
  try {
    payload = JSON.parse(approval.typedData)
  } catch {
    payload = null
  }

  const domain = (payload?.domain ?? {}) as Record<string, unknown>
  const primaryType = String(payload?.primaryType ?? 'unknown')
  const signedDomain = signedDomainFields(domain, payload?.types)
  const { rows, truncated } = flattenTypedData(
    payload?.message,
    payload?.types,
    payload?.primaryType,
  )
  const hasShortenedValues = rows.some(
    row =>
      row.key.length > MAX_VALUE_LENGTH ||
      (row.value !== null && row.value.length > MAX_VALUE_LENGTH),
  )

  return (
    <>
      <p className="mb-2 text-13 font-medium text-neutral-50">Request</p>
      <div className="mb-4 flex flex-col gap-1 rounded-16 border border-neutral-10 bg-neutral-2.5 px-4 py-3">
        {signedDomain.has('name') && domain.name !== undefined && (
          <DetailRow label="Domain" value={String(domain.name)} />
        )}
        {signedDomain.has('verifyingContract') &&
          domain.verifyingContract !== undefined && (
            <DetailRow
              label="Contract"
              value={String(domain.verifyingContract)}
            />
          )}
        <DetailRow label="Type" value={primaryType} />
      </div>

      <p className="mb-2 text-13 font-medium text-neutral-50">Message</p>
      <div className="mb-4 rounded-16 border border-neutral-10 bg-neutral-2.5 px-4 py-3">
        {rows.length === 0 ? (
          <p className="text-13 text-neutral-50">
            {truncated
              ? 'This message could not be read. Decline unless you trust this dApp.'
              : 'No message fields'}
          </p>
        ) : (
          <ul className="flex flex-col gap-0.5">
            {rows.map((row, index) => (
              <li
                key={`${row.depth}-${row.key}-${index}`}
                className="flex gap-2 text-13"
                style={{ paddingLeft: `${row.depth * 12}px` }}
              >
                <InspectableText
                  value={row.key}
                  className="max-w-[50%] shrink-0 text-neutral-50"
                />
                {row.value !== null && (
                  <InspectableText
                    value={row.value}
                    className="text-neutral-100"
                  />
                )}
              </li>
            ))}
          </ul>
        )}
        {truncated && rows.length > 0 && (
          <p className="mt-2 text-11 text-neutral-50">
            Some signed fields are hidden. Sign only if you trust this dApp.
          </p>
        )}
        {hasShortenedValues && (
          <p className="mt-2 text-11 text-neutral-50">
            Long values are shortened by default. Use Show full value to inspect
            them before signing.
          </p>
        )}
      </div>

      <AccountInfo address={approval.address} name={approval.accountName} />
      <NetworkInfo chainId={approval.chainId} />
    </>
  )
}

function TransactionContent({
  approval,
}: {
  approval: Extract<PendingApproval, { type: 'eth_sendTransaction' }>
}) {
  const value = formatEther(BigInt(approval.value))

  return (
    <>
      <div className="mb-4 flex flex-col gap-1 rounded-16 border border-neutral-10 bg-neutral-2.5 px-4 py-3">
        <div className="mb-1 flex items-center justify-between gap-2">
          <p className="text-13 font-medium text-neutral-50">Transaction</p>
          {approval.data && (
            <span className="rounded-6 bg-neutral-10 px-1.5 py-0.5 text-11 font-medium text-neutral-100">
              Contract interaction
            </span>
          )}
        </div>
        <DetailRow label="To" value={approval.to} />
        <DetailRow label="Amount" value={`${value} ETH`} />
        <DetailRow label="Max fee" value={`${approval.maxFeeEth} ETH`} />
      </div>

      {approval.data && (
        <>
          <p className="mb-2 text-13 font-medium text-neutral-50">Data</p>
          <div className="mb-4 rounded-16 border border-neutral-10 bg-neutral-2.5 px-4 py-3">
            <InspectableText
              value={approval.data}
              className="font-mono text-11 text-neutral-100"
            />
          </div>
        </>
      )}

      <AccountInfo address={approval.address} name={approval.accountName} />
      <NetworkInfo chainId={approval.chainId} />
    </>
  )
}

/** A label/value line, shared by the typed-data and transaction views. */
function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 text-13">
      <span className="shrink-0 text-neutral-50">{label}</span>
      <InspectableText value={value} className="font-medium text-neutral-100" />
    </div>
  )
}

function InspectableText({
  value,
  className,
}: {
  value: string
  className?: string
}) {
  const [expanded, setExpanded] = useState(false)
  const isLong = value.length > MAX_VALUE_LENGTH

  return (
    <span className={`min-w-0 break-all ${className ?? ''}`}>
      <span
        className={
          expanded ? 'block max-h-48 overflow-y-auto whitespace-pre-wrap' : ''
        }
      >
        {expanded ? value : clip(value)}
      </span>
      {isLong && (
        <button
          type="button"
          className="mt-1 block py-1.5 text-11 font-medium text-customisation-blue-50 hover:underline"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? 'Hide full value' : 'Show full value'}
        </button>
      )}
    </span>
  )
}

function SignContent({
  approval,
}: {
  approval: Extract<PendingApproval, { type: 'personal_sign' }>
}) {
  const readableMessage = personalMessageText(approval.message)

  return (
    <>
      <p className="mb-2 text-13 font-medium text-neutral-50">Message</p>
      <div className="mb-4 overflow-y-auto rounded-16 border border-neutral-10 bg-neutral-2.5 px-4 py-3">
        <pre className="whitespace-pre-wrap break-words text-13 text-neutral-100">
          {readableMessage}
        </pre>
      </div>
      <AccountInfo address={approval.address} name={approval.accountName} />
      <NetworkInfo chainId={approval.chainId} />
    </>
  )
}
