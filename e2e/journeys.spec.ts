import { test, expect, connectDemoAccount, DEMO_ADDRESS } from './fixtures/test';
import {
  type ApiTimelineItem,
  type ApiVault,
  SUCCESS_DESTINATION,
  FAILURE_DESTINATION,
  VERIFIER_ADDRESS,
} from './fixtures/fakeApi';

test.describe('Disciplr End-to-End Journeys', () => {
  test('Journey 1: Landing → "Try the demo account" → Dashboard shows data', async ({
    page,
  }) => {
    await page.goto('/');

    // Landing page displays main heading and demo account CTA
    await expect(
      page.getByRole('heading', {
        level: 1,
        name: /Secure Time‑Locked Capital Vaults on Stellar/i,
      }),
    ).toBeVisible();

    const demoButton = page.getByRole('button', {
      name: /try the demo account/i,
    });
    await expect(demoButton).toBeVisible();
    await demoButton.click();

    // Redirected to Dashboard
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole('heading', { level: 1, name: /dashboard/i }),
    ).toBeVisible();

    // Dashboard shows summary cards and seeded active vault from mocked API
    await expect(page.getByText(/Total Locked/i)).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 2, name: 'Your vaults' }),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /Seed Active Vault/i }),
    ).toBeVisible();
  });

  test('Journey 2: Create a vault with 2 milestones → redirected to its detail page with the correct amount and milestones', async ({
    page,
  }) => {
    await connectDemoAccount(page);

    // Navigate to create vault page
    await page.getByRole('link', { name: /\+ Create Vault|Create Vault/i }).first().click();
    await expect(page).toHaveURL(/\/vaults\/create/);
    await expect(
      page.getByRole('heading', { level: 1, name: /create vault/i }),
    ).toBeVisible();

    await page.getByLabel(/vault name/i).fill('Project Delivery Vault');

    // Fill in Amount (milestone rows also carry amount labels: scope to the first).
    await page.getByLabel(/amount \(usdc\)/i).first().fill('1000');

    // Choose 30 days preset deadline
    await page.getByRole('button', { name: '30 days' }).click();

    // Fill valid checksummed destination addresses
    await page.getByLabel(/success destination/i).fill(SUCCESS_DESTINATION);
    await page.getByLabel(/failure destination/i).fill(FAILURE_DESTINATION);
    await page.getByLabel(/verifier address/i).fill(VERIFIER_ADDRESS);

    // Fill Milestone 1
    await page.getByLabel(/milestone 1 title/i).fill('Architecture and Design Approval');
    await page.getByLabel(/milestone 1 criteria/i).fill('Approved specifications signed by verifier');

    // Add Milestone 2
    await page.getByRole('button', { name: /add milestone/i }).click();
    await page.getByLabel(/milestone 2 title/i).fill('Smart Contract Deployment');
    await page.getByLabel(/milestone 2 criteria/i).fill('Mainnet contract verified on-chain');

    // Submit to Review
    await page.getByRole('button', { name: /^create vault$/i }).click();

    // Review screen displays details
    await expect(
      page.getByRole('heading', { level: 2, name: /review vault details/i }),
    ).toBeVisible();
    await expect(page.getByText('Architecture and Design Approval')).toBeVisible();
    await expect(page.getByText('Smart Contract Deployment')).toBeVisible();

    // Confirm creation
    await page.getByRole('button', { name: /confirm vault/i }).click();

    // Redirected to detail page
    await expect(page).toHaveURL(/\/vaults\/(v-|demo-)/);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Project Delivery Vault' }),
    ).toBeVisible();

    // Verify amount and both milestones on detail page
    await expect(page.getByText('1,000.00 USDC').first()).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Architecture and Design Approval' }),
    ).toBeVisible();
    await expect(
      page.getByRole('heading', { level: 3, name: 'Smart Contract Deployment' }),
    ).toBeVisible();
  });

  test('Journey 3: Verifier wallet validates both milestones → status Completed and release event in Transactions', async ({
    page,
    fakeApi,
  }) => {
    const vaultId = 'journey3-validate-vault';
    const journeyVault: ApiVault = {
      id: vaultId,
      name: 'Milestone Completion Vault',
      creator: DEMO_ADDRESS,
      verifier: DEMO_ADDRESS,
      amount: '5000',
      status: 'active',
      startDate: '2026-10-01T00:00:00.000Z',
      endDate: '2026-12-31T00:00:00.000Z',
      successDestination: SUCCESS_DESTINATION,
      failureDestination: FAILURE_DESTINATION,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      milestones: [
        {
          id: 'm-journey3-1',
          title: 'Milestone Phase 1',
          amount: '2500',
          dueDate: '2026-11-15T00:00:00.000Z',
          status: 'pending',
        },
        {
          id: 'm-journey3-2',
          title: 'Milestone Phase 2',
          amount: '2500',
          dueDate: '2026-12-31T00:00:00.000Z',
          status: 'pending',
        },
      ],
      activity: [
        {
          id: 'tx-j3-create',
          type: 'create',
          vaultId,
          amount: '5000',
          status: 'confirmed',
          hash: '0xseedcreate00000000000000000000000000000003',
          memo: 'Vault created',
          createdAt: '2026-10-01T00:00:00.000Z',
        },
      ],
    };
    fakeApi.seedVault(journeyVault);

    await connectDemoAccount(page);

    // Navigate to the vault
    await page.goto(`/vaults/${vaultId}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Milestone Completion Vault' }),
    ).toBeVisible();

    // Validate Milestone 1
    await page.getByRole('button', { name: /^validate milestone$/i }).click();
    const modal1 = page.getByRole('dialog');
    await expect(modal1).toBeVisible();
    await modal1.getByRole('button', { name: 'Validate' }).click();
    await expect(modal1).not.toBeVisible();

    // Validate Milestone 2
    await page.getByRole('button', { name: /^validate milestone$/i }).click();
    const modal2 = page.getByRole('dialog');
    await expect(modal2).toBeVisible();
    await modal2.getByRole('button', { name: 'Validate' }).click();
    await expect(modal2).not.toBeVisible();

    // Status is now Completed
    await expect(page.getByLabel('Completed').first()).toBeVisible();

    // Demo mode cannot read the server timeline: the card falls back to the
    // derived lifecycle stages with a small "Derived" hint (#1780).
    await expect(page.getByText('Derived from vault status')).toBeVisible();

    // Navigate to Transactions page
    await page.getByRole('link', { name: /transactions/i }).first().click();
    await expect(page).toHaveURL(/\/transactions/);
    await expect(
      page.getByRole('heading', { level: 1, name: /transactions/i }),
    ).toBeVisible();

    // Verify release event in Transactions table
    const table = page.getByRole('table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Funds released' })).toBeVisible();
    await expect(table.getByRole('row', { name: /Funds released/i })).toContainText('Milestone Completion Vault');
  });

  test('Journey 4: Creator cancel flow → Cancelled and refund event in Transactions', async ({
    page,
    fakeApi,
  }) => {
    const vaultId = 'journey4-cancel-vault';
    const cancelVault: ApiVault = {
      id: vaultId,
      name: 'Cancellation Target Vault',
      creator: DEMO_ADDRESS,
      verifier: DEMO_ADDRESS,
      amount: '3500',
      status: 'active',
      startDate: '2026-10-01T00:00:00.000Z',
      endDate: '2026-12-31T00:00:00.000Z',
      successDestination: SUCCESS_DESTINATION,
      failureDestination: FAILURE_DESTINATION,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      milestones: [
        {
          id: 'm-j4-1',
          title: 'Unfinished Milestone',
          amount: '3500',
          dueDate: '2026-11-30T00:00:00.000Z',
          status: 'pending',
        },
      ],
      activity: [
        {
          id: 'tx-j4-create',
          type: 'create',
          vaultId,
          amount: '3500',
          status: 'confirmed',
          hash: '0xseedcreate00000000000000000000000000000004',
          memo: 'Vault created',
          createdAt: '2026-10-01T00:00:00.000Z',
        },
      ],
    };
    fakeApi.seedVault(cancelVault);

    await connectDemoAccount(page);

    // Navigate to vault detail
    await page.goto(`/vaults/${vaultId}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Cancellation Target Vault' }),
    ).toBeVisible();

    // Click Cancel Vault
    await page.getByRole('button', { name: /^cancel vault$/i }).click();
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await modal.getByRole('button', { name: 'Cancel Vault' }).click();
    await expect(modal).not.toBeVisible();

    // Creator cancellation marks the vault Cancelled (not Failed).
    await expect(page.getByLabel('Cancelled').first()).toBeVisible();

    // Navigate to Transactions page
    await page.getByRole('link', { name: /transactions/i }).first().click();
    await expect(page).toHaveURL(/\/transactions/);

    // Verify the cancellation event in the Transactions table
    const table = page.getByRole('table');
    await expect(table).toBeVisible();
    await expect(table.getByRole('cell', { name: 'Vault cancelled' })).toBeVisible();
    await expect(table.getByRole('row', { name: /Vault cancelled/i })).toContainText('Cancellation Target Vault');
  });

  test('Journey 5: Deep link to a non-existent vault → not-found view', async ({
    page,
  }) => {
    await connectDemoAccount(page);

    // Deep link directly to a non-existent vault id
    await page.goto('/vaults/nonexistent-vault-999');

    // Not-found view is displayed
    await expect(
      page.getByRole('heading', { level: 2, name: /vault not found/i }),
    ).toBeVisible();
    await expect(
      page.getByText('No vault with ID "nonexistent-vault-999" exists.'),
    ).toBeVisible();
    await expect(
      page.getByRole('link', { name: /← Back to Vaults/i }),
    ).toBeVisible();
  });

  test('Journey 6: Deep-linked vault renders the server timeline events, drops malformed rows and collapses the tail behind Show all', async ({
    page,
    fakeApi,
  }) => {
    const vaultId = 'journey6-timeline-vault';
    fakeApi.seedVault({
      id: vaultId,
      name: 'Server Timeline Vault',
      creator: DEMO_ADDRESS,
      verifier: DEMO_ADDRESS,
      amount: '1200',
      status: 'active',
      startDate: '2026-10-01T00:00:00.000Z',
      endDate: '2026-12-31T00:00:00.000Z',
      successDestination: SUCCESS_DESTINATION,
      failureDestination: FAILURE_DESTINATION,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      milestones: [
        {
          id: 'm-j6-1',
          title: 'Timeline Milestone',
          amount: '1200',
          dueDate: '2026-12-01T00:00:00.000Z',
          status: 'pending',
        },
      ],
      activity: [],
    });

    const TX_HASH =
      'a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90';
    const timeline: ApiTimelineItem[] = [
      // Authoritative events, intentionally out of chronological order.
      {
        timestamp: '2026-10-04T09:00:00.000Z',
        data: { type: 'release', tx_hash: TX_HASH, from_account: DEMO_ADDRESS },
      },
      {
        timestamp: '2026-10-01T08:00:00.000Z',
        data: { action: 'vault.created', creator: DEMO_ADDRESS, actor_user_id: 'user-1' },
      },
      {
        timestamp: '2026-10-02T10:30:00.000Z',
        data: { type: 'validate', tx_hash: TX_HASH, verifier: VERIFIER_ADDRESS },
      },
      // Unknown backend type: rendered with a neutral label, never crashes.
      {
        timestamp: '2026-10-05T09:00:00.000Z',
        data: { type: 'stake', tx_hash: TX_HASH },
      },
      // Malformed row (missing timestamp): dropped client-side.
      { data: { type: 'redirect', amount: '10' } },
    ];
    // Additional valid events push the list past the collapse limit.
    for (let i = 0; i < 10; i++) {
      timeline.push({
        timestamp: new Date(Date.UTC(2026, 9, 6 + i, 9)).toISOString(),
        data: { type: 'validate', tx_hash: TX_HASH, from_account: DEMO_ADDRESS },
      });
    }
    fakeApi.seedTimeline(vaultId, timeline);

    // Deep link without a wallet: the timeline read does not depend on the wallet.
    await page.goto(`/vaults/${vaultId}`);
    await expect(
      page.getByRole('heading', { level: 1, name: 'Server Timeline Vault' }),
    ).toBeVisible();

    const eventList = page.locator('ol.vault-timeline__events');
    await expect(eventList).toBeVisible();

    // Chronological order (audit creation first, then validation, then release).
    const items = eventList.locator('li');
    await expect(items).toHaveCount(10);
    await expect(items.nth(0)).toContainText('Vault Created');
    await expect(items.nth(1)).toContainText('Milestone Validated');
    await expect(items.nth(2)).toContainText('Funds Released');

    // Every rendered item carries a machine-readable timestamp.
    await expect(eventList.locator('time[datetime]').first()).toHaveAttribute(
      'datetime',
      '2026-10-01T08:00:00.000Z',
    );

    // Transaction rows link to the explorer (wallet-less network → testnet).
    const txLink = page.getByRole('link', { name: 'View transaction' }).first();
    await expect(txLink).toHaveAttribute(
      'href',
      `https://stellar.expert/explorer/testnet/tx/${TX_HASH}`,
    );

    // The malformed row was dropped and the tail is collapsed behind Show all.
    await expect(page.getByText('Funds Redirected')).toHaveCount(0);
    const showAll = page.getByRole('button', { name: /Show all \(/i });
    await expect(showAll).toBeVisible();
    await showAll.click();

    await expect(items).toHaveCount(14);
    await expect(items.nth(3)).toContainText('Vault Event');
  });

  test('Journey 7: Timeline endpoint failure never blocks the vault detail view', async ({
    page,
    fakeApi,
  }) => {
    const vaultId = 'journey7-timeline-outage';
    fakeApi.seedVault({
      id: vaultId,
      name: 'Timeline Outage Vault',
      creator: DEMO_ADDRESS,
      verifier: DEMO_ADDRESS,
      amount: '700',
      status: 'active',
      startDate: '2026-10-01T00:00:00.000Z',
      endDate: '2026-12-31T00:00:00.000Z',
      successDestination: SUCCESS_DESTINATION,
      failureDestination: FAILURE_DESTINATION,
      createdAt: '2026-10-01T00:00:00.000Z',
      updatedAt: '2026-10-01T00:00:00.000Z',
      milestones: [
        {
          id: 'm-j7-1',
          title: 'Outage Milestone',
          amount: '700',
          dueDate: '2026-12-01T00:00:00.000Z',
          status: 'pending',
        },
      ],
      activity: [],
    });

    fakeApi.failNext(500, { path: '/timeline' });

    await page.goto(`/vaults/${vaultId}`);

    // The vault still renders in full, with the derived timeline fallback.
    await expect(
      page.getByRole('heading', { level: 1, name: 'Timeline Outage Vault' }),
    ).toBeVisible();
    await expect(page.getByText('Derived from vault status')).toBeVisible();
    await expect(page.getByText('Milestones')).toBeVisible();
    await expect(page.locator('ol.vault-timeline__events')).toHaveCount(0);
  });

  test('Freighter: extension messaging stubbed to show the "Freighter not installed" path', async ({
    page,
  }) => {
    // Stub extension messaging to immediately signal Freighter extension is not installed
    await page.addInitScript(() => {
      window.addEventListener('message', (event) => {
        if (event.data?.source === 'FREIGHTER_EXTERNAL_MSG_REQUEST') {
          window.postMessage(
            {
              source: 'FREIGHTER_EXTERNAL_MSG_RESPONSE',
              messageId: event.data.messageId,
              messagedId: event.data.messageId,
              apiError: 'Freighter is not installed',
              error: 'Freighter is not installed',
            },
            '*',
          );
        }
      });
    });

    await page.goto('/');

    // Open wallet connect modal
    const connectButton = page.getByRole('button', { name: /connect wallet/i }).first();
    await expect(connectButton).toBeVisible();
    await connectButton.click();

    // Modal is open
    const modal = page.getByRole('dialog');
    await expect(modal).toBeVisible();
    await expect(
      modal.getByRole('heading', { level: 2, name: /connect wallet/i }),
    ).toBeVisible();

    // Click Freighter option
    const freighterOption = modal.getByRole('button', { name: /freighter/i });
    await expect(freighterOption).toBeVisible();
    await freighterOption.click();

    // Header button displays "Connection Failed"
    const failedButton = page.getByRole('button', { name: /connection failed/i }).first();
    await expect(failedButton).toBeVisible();

    // Clicking "Connection Failed" displays the error inside the modal
    await failedButton.click();
    await expect(page.getByText(/Freighter is not installed/i)).toBeVisible();
  });
});
