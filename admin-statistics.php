<?php

/**
 * Statistics
 *
 * How many websites use the API through the browser components, and with which
 * component, from `GET /admin/installations/summary` (API, client keys #1090);
 * and which applications made how many requests, from `GET /admin/statistics`.
 *
 * A website counts under every component it was seen with, so the component rows
 * can add up to more than the total; the page says so under the table. Request
 * counts, and activity under any key but the latest, need Redis on the API.
 *
 * Global-admin only, like the API routes it reads.
 */

include_once 'includes/common.php';

if (!$authHelper->isAuthenticated) {
    header('Location: index.php');
    exit;
}

if (!$authHelper->hasRole('admin')) {
    header('Location: admin-dashboard.php');
    exit;
}

$esc = static fn (string $s): string => htmlspecialchars($s, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');

?>
<!doctype html>
<html lang="<?php echo $esc($i18n->LOCALE); ?>">
<head>
    <title><?php
        $pageTitle     = _('Statistics');
        $calendarTitle = _('Catholic Liturgical Calendar');
        echo $esc($pageTitle) . ' - ' . $esc($calendarTitle);
    ?></title>
    <?php include_once('./layout/head.php'); ?>
</head>
<body class="sb-nav-fixed">
    <?php include_once('./layout/header.php'); ?>

    <h1 class="h3 mb-3 text-black" style="--bs-text-opacity: .6;">
        <i class="fas fa-chart-bar me-2"></i><?php echo $esc(_('Statistics')); ?>
    </h1>

    <p class="text-muted">
        <?php echo $esc(_('Websites that use the API through the browser components, recorded from the client key each component sends, and the applications that use it, with their requests.')); ?>
    </p>

    <div class="d-flex flex-wrap align-items-center gap-2 mb-3">
        <label for="daysSelect" class="form-label mb-0"><?php echo $esc(_('Period')); ?></label>
        <select id="daysSelect" class="form-select form-select-sm w-auto">
            <option value="7"><?php echo $esc(_('Last 7 days')); ?></option>
            <option value="30" selected><?php echo $esc(_('Last 30 days')); ?></option>
            <option value="90"><?php echo $esc(_('Last 90 days')); ?></option>
            <option value="365"><?php echo $esc(_('Last 365 days')); ?></option>
        </select>
        <span id="sinceNote" class="small text-muted"></span>
        <button type="button" id="refreshBtn" class="btn btn-sm btn-outline-secondary ms-auto">
            <i class="fas fa-sync-alt me-1"></i><?php echo $esc(_('Refresh')); ?>
        </button>
    </div>

    <div id="loadError" class="alert alert-danger d-none" role="alert"></div>

    <div id="totalsRow" class="row" aria-live="polite"></div>

    <div class="card shadow mb-4">
        <div class="card-header">
            <i class="fas fa-puzzle-piece me-2"></i><?php echo $esc(_('Websites per component')); ?>
        </div>
        <div class="card-body p-0">
            <div class="table-responsive">
                <table class="table table-hover mb-0 align-middle">
                    <thead class="table-light">
                        <tr>
                            <th scope="col"><?php echo $esc(_('Component')); ?></th>
                            <th scope="col"><?php echo $esc(_('Versions')); ?></th>
                            <th scope="col" class="text-end"><?php echo $esc(_('Websites')); ?></th>
                            <th scope="col" class="text-end"><?php echo $esc(_('Active')); ?></th>
                            <th scope="col" class="text-end"><?php echo $esc(_('New')); ?></th>
                            <th scope="col" class="text-end"><?php echo $esc(_('Requests')); ?></th>
                            <th scope="col" class="text-end"><?php echo $esc(_('Active keys')); ?></th>
                        </tr>
                    </thead>
                    <tbody id="componentsTableBody"></tbody>
                </table>
            </div>
        </div>
        <div class="card-footer small text-muted">
            <p class="mb-1"><?php echo $esc(_('A website that uses several components is counted under each of them, so the rows can add up to more than the total.')); ?></p>
            <p class="mb-0"><?php echo $esc(_('Request counts are collected only when the API has Redis. Without it, a website is active only under the component of the last key it used.')); ?></p>
        </div>
    </div>

    <div class="card shadow mb-4">
        <div class="card-header">
            <i class="fas fa-key me-2"></i><?php echo $esc(_('Applications')); ?>
        </div>
        <div class="card-body p-0">
            <div class="table-responsive">
                <table class="table table-hover mb-0 align-middle">
                    <thead class="table-light">
                        <tr>
                            <th scope="col"><?php echo $esc(_('Application')); ?></th>
                            <th scope="col"><?php echo $esc(_('Owner')); ?></th>
                            <th scope="col" class="text-end"><?php echo $esc(_('Requests')); ?></th>
                            <th scope="col"><?php echo $esc(_('Last used')); ?></th>
                        </tr>
                    </thead>
                    <tbody id="applicationsTableBody"></tbody>
                </table>
            </div>
        </div>
        <div class="card-footer small text-muted" id="usageNote"></div>
    </div>

    <?php include_once('./layout/footer.php'); ?>

    <!-- Config for JavaScript (assets/js/admin-statistics.js, auto-loaded by layout/footer.php) -->
    <script>
        window.AdminStatisticsConfig = {
            apiUrl: <?php echo json_encode($apiBaseUrl, JSON_HEX_TAG); ?>,
            i18n: {
                locale:          <?php echo json_encode(str_replace('_', '-', $i18n->LOCALE), JSON_HEX_TAG); ?>,
                websites:        <?php echo json_encode(_('Websites'), JSON_HEX_TAG); ?>,
                activeWebsites:  <?php echo json_encode(_('Active in the period'), JSON_HEX_TAG); ?>,
                newWebsites:     <?php echo json_encode(_('New in the period'), JSON_HEX_TAG); ?>,
                blockedWebsites: <?php echo json_encode(_('Blocked'), JSON_HEX_TAG); ?>,
                requests:        <?php echo json_encode(_('Website requests in the period'), JSON_HEX_TAG); ?>,
                noComponents:    <?php echo json_encode(_('No client keys have been minted yet.'), JSON_HEX_TAG); ?>,
                never:           <?php echo json_encode(_('Never'), JSON_HEX_TAG); ?>,
                system:          <?php echo json_encode(_('System'), JSON_HEX_TAG); ?>,
                noApplications:  <?php echo json_encode(_('No applications yet.'), JSON_HEX_TAG); ?>,
                <?php // translators: %1$s subscription requests, %2$s requests made without a key, %3$s requests made with a deleted key (all counts) ?>
                usageNote:       <?php echo json_encode(_('Also %1$s subscription requests, %2$s without a key and %3$s from deleted keys.'), JSON_HEX_TAG); ?>,
                loading:         <?php echo json_encode(_('Loading…'), JSON_HEX_TAG); ?>,
                <?php // translators: %s is the date the period starts on, e.g. "6 November 2026" ?>
                since:           <?php echo json_encode(_('Since %s'), JSON_HEX_TAG); ?>,
                <?php // translators: %s is the error reported by the API or the browser ?>
                loadFailed:      <?php echo json_encode(_('Could not load statistics: %s'), JSON_HEX_TAG); ?>
            }
        };
    </script>
</body>
</html>
