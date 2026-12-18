<?php

/**
 * Admin Status Board Component
 *
 * The status board shared by the admin review pages (admin-applications.php,
 * admin-changes.php): one stats card per status, a tab per status with a
 * Refresh button, and a tab panel per status whose body the page's script fills.
 */

/**
 * Renders the stats cards, the status tabs and the tab panels of an admin review page.
 *
 * Each status `key` names the page's elements: the `{key}Count` stats heading, the
 * `{key}-tab` button, the `{key}-panel` panel and its `{key}{$bodyIdSuffix}` body. The
 * first status is the active tab, and its tab carries the `pendingBadge` count.
 *
 * @param list<array{key: string, icon: string, color: string, label: string}> $statuses
 *        The statuses in display order; `icon` is a Font Awesome class, `color` a
 *        Bootstrap contextual color and `label` the already translated label.
 * @param string $bodyIdSuffix The suffix of each panel body id, e.g. `ApplicationsBody`.
 */
function renderAdminStatusBoard(array $statuses, string $bodyIdSuffix): void
{
    $esc = static fn (string $value): string => htmlspecialchars($value, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

    $lastIndex = count($statuses) - 1;
    ?>
    <!-- Stats Cards -->
    <div class="row mb-4">
    <?php foreach ($statuses as $index => $status) { ?>
        <div class="<?php echo $index === $lastIndex ? 'col-md-3' : 'col-md-3 mb-3 mb-md-0'; ?>">
            <div class="card border-<?php echo $esc($status['color']); ?> h-100">
                <div class="card-body text-center">
                    <i class="fas <?php echo $esc($status['icon']); ?> fa-2x text-<?php echo $esc($status['color']); ?> mb-2"></i>
                    <h4 class="mb-0" id="<?php echo $esc($status['key']); ?>Count">
                        <span class="spinner-border spinner-border-sm" role="status"></span>
                    </h4>
                    <small class="text-muted"><?php echo $esc($status['label']); ?></small>
                </div>
            </div>
        </div>
    <?php } ?>
    </div>

    <!-- Filter Tabs -->
    <ul class="nav nav-tabs mb-3" id="statusTabs" role="tablist">
    <?php foreach ($statuses as $index => $status) {
        $key = $esc($status['key']);
        ?>
        <li class="nav-item" role="presentation">
            <button class="nav-link<?php echo $index === 0 ? ' active' : ''; ?>" id="<?php echo $key; ?>-tab" data-bs-toggle="tab" data-bs-target="#<?php echo $key; ?>-panel"
                    type="button" role="tab" aria-controls="<?php echo $key; ?>-panel" aria-selected="<?php echo $index === 0 ? 'true' : 'false'; ?>">
                <i class="fas <?php echo $esc($status['icon']); ?> me-1"></i><?php echo $esc($status['label']); ?>
            <?php if ($index === 0) { ?>
                <span class="badge bg-warning text-dark ms-1" id="pendingBadge">0</span>
            <?php } ?>
            </button>
        </li>
    <?php } ?>
        <li class="nav-item ms-auto">
            <button class="btn btn-outline-primary btn-sm" id="refreshBtn" data-requires-auth>
                <i class="fas fa-sync-alt me-1"></i><?php echo $esc(_('Refresh')); ?>
            </button>
        </li>
    </ul>

    <!-- Tab Content -->
    <div class="tab-content" id="statusTabContent">
    <?php foreach ($statuses as $index => $status) {
        $key = $esc($status['key']);
        ?>
        <div class="tab-pane fade<?php echo $index === 0 ? ' show active' : ''; ?>" id="<?php echo $key; ?>-panel" role="tabpanel" aria-labelledby="<?php echo $key; ?>-tab">
            <div class="card shadow">
                <div class="card-body" id="<?php echo $key . $esc($bodyIdSuffix); ?>">
                    <div class="text-center text-muted">
                        <i class="fas fa-spinner fa-spin me-2"></i><?php echo $esc(_('Loading...')); ?>
                    </div>
                </div>
            </div>
        </div>
    <?php } ?>
    </div>
    <?php
}
