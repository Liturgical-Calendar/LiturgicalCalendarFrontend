<?php

/**
 * Public usage statistics of the API: aggregate figures, no websites or applications named.
 */

include_once 'includes/common.php';

$statisticsConfig = [
    'locale'              => str_replace('_', '-', $i18n->LOCALE),
    /** translators: card label - how many applications are registered with the API */
    'applications'        => _('Applications'),
    /** translators: card label - how many websites send requests to the API */
    'websites'            => _('Websites'),
    /** translators: note under the websites figure. %1$s = a number */
    'activeWebsites'      => _('%1$s active in the last 30 days'),
    /** translators: card label - the number of requests from websites and applications since counting began */
    'requestsSinceStart'  => _('Requests since the start'),
    /** translators: sentence under the figures. %1$s = a number of requests, %2$s = a number of requests */
    'ownAndSubscriptions' => _('Our own websites made %1$s requests and calendar subscriptions %2$s.'),
    /** translators: chart legend and table column - requests from other people's websites and applications */
    'external'            => _('Websites and applications'),
    /** translators: chart legend and table column - requests from the websites of this project */
    'own'                 => _('Our own websites'),
    /** translators: chart legend and table column - requests from calendar subscriptions in calendar apps */
    'subscriptions'       => _('Calendar subscriptions'),
    /** translators: chart title and accessible name of the chart */
    'chartTitle'          => _('Requests by month'),
    /** translators: shown when the API has not counted any request yet */
    'nothingCounted'      => _('Nothing has been counted yet.'),
    /** translators: note under the requests figure. %1$s = a month and year, e.g. "January 2027" */
    'since'               => _('Counting since %1$s'),
    /** translators: note under the chart on a narrow screen. %1$s = a number of months */
    'recentMonths'        => _('The chart shows the last %1$s months. Every month is in the table below.'),
    /** translators: shown when the statistics could not be loaded */
    'notAvailable'        => _('Statistics are not available right now.'),
];

?><!doctype html>
<html lang="<?php echo $i18n->LOCALE; ?>">
<head>
    <title><?php
        /** translators: part of page title - refers to the Catholic liturgical calendar */
        echo _('General Roman Calendar') . ' - ';
        /** translators: part of page title - the usage statistics page */
        echo _('Statistics');
    ?></title>
    <?php include_once('./layout/head.php'); ?>
</head>
<body class="sb-nav-fixed">

    <?php include_once('./layout/header.php'); ?>

        <!-- Page Heading -->
        <h1 class="h3 mb-2 text-black" style="--bs-text-opacity: .6;"><?php
            /** translators: main heading of the statistics page */
            echo _('Statistics');
        ?></h1>
        <p><?php
            /** translators: introduction on the statistics page */
            echo _('These figures come from the requests made to the API. They are totals only: no website and no application is named.');
        ?></p>

        <div id="statisticsError" class="alert alert-warning d-none" role="alert"></div>

        <div id="statisticsFigures" aria-live="polite"></div>

        <div class="card mb-4" id="statisticsChartCard">
            <div class="card-header"><?php
                /** translators: heading of the card with the monthly chart */
                echo _('Requests by month');
            ?></div>
            <div class="card-body position-relative">
                <div id="statisticsLegend"></div>
                <div id="statisticsChart"></div>
                <div id="statisticsTooltip" class="stat-tooltip d-none" aria-hidden="true"></div>
            </div>
        </div>

        <div class="card mb-4" id="statisticsYearsCard">
            <div class="card-header"><?php
                /** translators: heading of the card with the table of requests per year */
                echo _('Requests by year');
            ?></div>
            <div class="card-body">
                <div class="table-responsive">
                    <table class="table table-sm mb-0">
                        <thead>
                            <tr>
                                <th scope="col"><?php
                                    /** translators: table column heading - a year or a month */
                                    echo _('Period');
                                ?></th>
                                <th scope="col" class="text-end"><?php echo htmlspecialchars($statisticsConfig['external']); ?></th>
                                <th scope="col" class="text-end"><?php echo htmlspecialchars($statisticsConfig['own']); ?></th>
                                <th scope="col" class="text-end"><?php echo htmlspecialchars($statisticsConfig['subscriptions']); ?></th>
                            </tr>
                        </thead>
                        <tbody id="statisticsYears"></tbody>
                    </table>
                </div>
            </div>
        </div>

        <details class="mb-4" id="statisticsMonthsDetails">
            <summary><?php
                /** translators: summary of a collapsed section that lists the requests of every month */
                echo _('Show every month');
            ?></summary>
            <div class="table-responsive mt-2">
                <table class="table table-sm">
                    <thead>
                        <tr>
                            <th scope="col"><?php echo _('Period'); ?></th>
                            <th scope="col" class="text-end"><?php echo htmlspecialchars($statisticsConfig['external']); ?></th>
                            <th scope="col" class="text-end"><?php echo htmlspecialchars($statisticsConfig['own']); ?></th>
                            <th scope="col" class="text-end"><?php echo htmlspecialchars($statisticsConfig['subscriptions']); ?></th>
                        </tr>
                    </thead>
                    <tbody id="statisticsMonths"></tbody>
                </table>
            </div>
        </details>

    <script>
        window.StatisticsConfig = { i18n: <?php echo json_encode($statisticsConfig, JSON_HEX_TAG | JSON_HEX_AMP | JSON_UNESCAPED_UNICODE); ?> };
    </script>

    <?php include_once('./layout/footer.php'); ?>
</body>
</html>
