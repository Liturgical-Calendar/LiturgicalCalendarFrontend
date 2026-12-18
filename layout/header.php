<?php
$currentPage = basename($_SERVER['SCRIPT_FILENAME'], '.php');

// $adminPages is defined in includes/common.php for centralized maintenance
$isAdminPage = in_array($currentPage, $adminPages, true);

$i18nDirs       = glob('i18n/*', GLOB_ONLYDIR);
$langsAvailable = ['en', ...array_map('basename', $i18nDirs !== false ? $i18nDirs : [])];
$langsAssoc     = [];
foreach ($langsAvailable as $lang) {
    $langsAssoc[$lang] = Locale::getDisplayLanguage($lang, $i18n->LOCALE);
}
asort($langsAssoc);
?>
<!-- Topbar -->
<nav class="sb-topnav navbar navbar-expand-lg navbar-light bg-white shadow">
    <!-- Navbar Brand -->
    <a class="navbar-brand text-danger ps-3" href="/">
        <i class="fas fa-cross me-2"></i><span class="d-none d-sm-inline"><?php echo _('Catholic Liturgical Calendar'); ?></span><span class="d-inline d-sm-none">LitCal</span>
    </a>

    <!-- Sidebar Toggle (Topbar) - only visible on lg+ screens where sidebar is shown -->
    <button class="btn btn-link btn-sm d-none d-lg-inline-block sidebarToggle" id="sidebarToggle"
            title="<?php echo htmlspecialchars(_('Toggle sidebar'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
        <i class="fas fa-table-columns"></i>
    </button>

    <!-- Always-visible controls: stay in the top bar on mobile instead of the hamburger menu, which holds only pages -->
    <ul class="navbar-nav navbar-nav-persistent flex-row align-items-center ms-auto order-lg-last">
        <li class="vr mx-2 d-none d-lg-block"></li>
        <!-- Language Selector -->
        <li class="nav-item dropdown">
            <a class="nav-link dropdown-toggle" href="#" id="langChoicesDropdown" role="button"
                data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false">
                <i class="fas fa-globe me-1"></i><span class="d-lg-none"><?php
                    echo htmlspecialchars(strtoupper(substr($i18n->LOCALE, 0, 2)), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                ?></span><span class="d-none d-xxl-inline"><?php
                    $currentLangDisplay = Locale::getDisplayLanguage($i18n->LOCALE, $i18n->LOCALE);
                    echo htmlspecialchars($currentLangDisplay !== false ? $currentLangDisplay : $i18n->LOCALE, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                ?></span>
            </a>
            <div class="dropdown-menu dropdown-menu-end shadow" aria-labelledby="langChoicesDropdown" id="langChoicesDropdownItems">
                <?php
                foreach ($langsAssoc as $key => $lang) {
                    $classList         = substr($i18n->LOCALE, 0, 2) === $key ? 'dropdown-item active' : 'dropdown-item';
                    $displayNameResult = Locale::getDisplayLanguage($key, 'en');
                    $displayName       = $displayNameResult !== false ? $displayNameResult : $key;
                    $localName         = $lang !== false ? $lang : $displayName;
                    // Add the English name, so that nobody gets stuck in a language they cannot read
                    $label = mb_strtolower($localName) === mb_strtolower($displayName) ? $localName : "$localName ($displayName)";
                    // Escape all values for safe HTML output
                    $safeClass = htmlspecialchars($classList, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                    $safeKey   = htmlspecialchars($key, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                    $safeTitle = htmlspecialchars($displayName, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                    $safeLabel = htmlspecialchars($label, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                    echo "<a class=\"$safeClass\" id=\"langChoice-$safeKey\" href=\"#\" title=\"$safeTitle\">$safeLabel</a>";
                }
                ?>
            </div>
        </li>
        <li class="vr mx-2 d-none d-lg-block"></li>
        <!-- Notifications: admin sees pending review queue; regular users see access-request status changes -->
        <?php $viewAllRequestsUrl = $authHelper->hasRole('admin') ? 'admin-dashboard.php' : 'permission-requests.php'; ?>
        <li class="nav-item dropdown<?php echo $authHelper->isAuthenticated ? '' : ' d-none'; ?>" id="notificationsContainer" data-requires-auth>
            <a class="nav-link position-relative" href="#" id="notificationsDropdown" role="button"
                data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false"
                title="<?php echo htmlspecialchars(_('Notifications'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                <i class="fas fa-bell"></i>
                <span class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none" id="notificationsBadge">
                    0
                </span>
            </a>
            <div class="dropdown-menu dropdown-menu-end shadow notifications-dropdown" aria-labelledby="notificationsDropdown">
                <h6 class="dropdown-header">
                    <i class="fas fa-bell me-2"></i><?php echo htmlspecialchars(_('Notifications'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                </h6>
                <div id="notificationsList">
                    <div class="dropdown-item text-muted text-center py-3">
                        <i class="fas fa-spinner fa-spin me-2"></i><?php echo htmlspecialchars(_('Loading...'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </div>
                </div>
                <div class="dropdown-divider"></div>
                <a class="dropdown-item text-center text-primary" href="<?php echo htmlspecialchars($viewAllRequestsUrl, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <small><?php echo htmlspecialchars(_('View all requests'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?></small>
                </a>
            </div>
        </li>
        <!-- Profile menu: login, or the signed-in user's name, profile link and logout.
             Server renders the initial state; includes/login-modal.php updates it after auth changes -->
        <?php
        // A first name reads better than the username, which under Zitadel can be very long;
        // the full username is shown on the profile page
        // (first non-empty value, as Auth.getDisplayName() does: a claim may be an empty string)
        $profileName  = array_find(
            [$authHelper->givenName, $authHelper->name, $authHelper->username],
            fn (?string $value): bool => $value !== null && $value !== ''
        );
        $accountLabel = _('Account');
        // Login and logout clicks are handled by includes/login-modal.php (OIDC and legacy alike):
        // the dropdown cannot open before Bootstrap's script, which the footer loads alongside it
        ?>
        <li class="nav-item dropdown" id="profileMenuContainer">
            <a class="nav-link dropdown-toggle" href="#" id="profileDropdown" role="button"
                data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false"
                title="<?php echo htmlspecialchars($accountLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>"
                aria-label="<?php echo htmlspecialchars($accountLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                <i class="fas fa-circle-user fa-lg"></i>
            </a>
            <div class="dropdown-menu dropdown-menu-end shadow profile-dropdown" aria-labelledby="profileDropdown">
                <div class="<?php echo $authHelper->isAuthenticated ? '' : 'd-none'; ?>" id="userMenuContainer" data-requires-auth>
                    <div id="userMenu">
                        <h6 class="dropdown-header text-truncate">
                            <i class="fas fa-user me-2"></i><span id="username"><?php
                                echo htmlspecialchars($profileName ?? '', ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                            ?></span>
                        </h6>
                        <a class="dropdown-item" href="user-profile.php" id="userInfo">
                            <i class="fas fa-id-card fa-fw me-2"></i><?php echo htmlspecialchars(_('View Profile'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                        </a>
                        <div class="dropdown-divider"></div>
                        <button type="button" class="dropdown-item text-danger" id="logoutBtn">
                            <i class="fas fa-sign-out-alt fa-fw me-2"></i><?php echo htmlspecialchars(_('Logout'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                        </button>
                    </div>
                </div>
                <div class="<?php echo $authHelper->isAuthenticated ? 'd-none' : ''; ?>" id="loginBtnContainer" data-requires-no-auth>
                    <button type="button" class="dropdown-item" id="loginBtn">
                        <i class="fas fa-sign-in-alt fa-fw me-2"></i><?php echo htmlspecialchars(_('Login'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </button>
                </div>
            </div>
        </li>
    </ul>

    <!-- Mobile toggle button -->
    <button class="navbar-toggler" type="button" data-bs-toggle="collapse" data-bs-target="#navbarContent" aria-controls="navbarContent" aria-expanded="false" aria-label="Toggle navigation">
        <span class="navbar-toggler-icon"></span>
    </button>

    <!-- Collapsible navbar content -->
    <div class="collapse navbar-collapse" id="navbarContent">
        <!-- Main navigation -->
        <ul class="navbar-nav me-auto mb-2 mb-lg-0 align-items-center">
            <?php $apiLabel = _('API'); ?>
            <li class="nav-item<?php echo $currentPage === 'index' || $currentPage === '' ? ' bg-info' : ''; ?>" id="topNavBar_API">
                <a class="nav-link<?php echo $currentPage === 'index' || $currentPage === '' ? ' active' : ''; ?>" href="./index.php"
                   title="<?php echo htmlspecialchars($apiLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-server me-1"></i><span class="nav-text"><?php echo $apiLabel; ?></span>
                </a>
            </li>
            <?php $usageLabel = _('Usage'); ?>
            <li class="nav-item<?php echo in_array($currentPage, ['usage', 'examples', 'liturgyOfAnyDay'], true) ? ' bg-info' : ''; ?>" id="topNavBar_Usage">
                <a class="nav-link<?php echo in_array($currentPage, ['usage', 'examples', 'liturgyOfAnyDay'], true) ? ' active' : ''; ?>" href="./usage.php"
                   title="<?php echo htmlspecialchars($usageLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-book-open me-1"></i><span class="nav-text"><?php echo $usageLabel; ?></span>
                </a>
            </li>
            <?php $translationsLabel = _('Translations'); ?>
            <li class="nav-item<?php echo $currentPage === 'translations' ? ' bg-info' : ''; ?>" id="topNavBar_Translations">
                <a class="nav-link<?php echo $currentPage === 'translations' ? ' active' : ''; ?>" href="./translations.php"
                   title="<?php echo htmlspecialchars($translationsLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-language me-1"></i><span class="nav-text"><?php echo $translationsLabel; ?></span>
                </a>
            </li>
            <?php $statisticsLabel = _('Statistics'); ?>
            <li class="nav-item<?php echo $currentPage === 'statistics' ? ' bg-info' : ''; ?>" id="topNavBar_Statistics">
                <a class="nav-link<?php echo $currentPage === 'statistics' ? ' active' : ''; ?>" href="./statistics.php"
                   title="<?php echo htmlspecialchars($statisticsLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-chart-bar me-1"></i><span class="nav-text"><?php echo $statisticsLabel; ?></span>
                </a>
            </li>
            <?php $aboutUsLabel = _('About us'); ?>
            <li class="nav-item<?php echo $currentPage === 'about' ? ' bg-info' : ''; ?>" id="topNavBar_AboutUs">
                <a class="nav-link<?php echo $currentPage === 'about' ? ' active' : ''; ?>" href="./about.php"
                   title="<?php echo htmlspecialchars($aboutUsLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-info-circle me-1"></i><span class="nav-text"><?php echo $aboutUsLabel; ?></span>
                </a>
            </li>
        </ul>
        <!-- Right side items -->
        <ul class="navbar-nav align-items-center">
            <?php
            $accuracyTestsUrl = $_ENV['ACCURACY_TESTS_URL'] ?? '';
            if (!empty($accuracyTestsUrl)) {
                $accuracyTestsLabel = _('Accuracy Tests');
            ?>
            <!-- Accuracy Tests Link -->
            <li class="nav-item">
                <a class="nav-link"
                   href="<?php echo htmlspecialchars($accuracyTestsUrl, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>"
                   title="<?php echo htmlspecialchars($accuracyTestsLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-arrow-up-right-from-square me-1"></i>
                    <span class="d-lg-none d-xxl-inline">
                        <?php echo htmlspecialchars($accuracyTestsLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </span>
                </a>
            </li>
            <?php } ?>
            <!-- GitHub Link -->
            <li class="nav-item">
                <a class="nav-link" href="https://github.com/Liturgical-Calendar/" target="_blank"
                   title="<?php echo htmlspecialchars(_('See the project repositories on GitHub'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fab fa-github me-1"></i><span class="d-lg-none d-xxl-inline">GitHub</span>
                </a>
            </li>
            <?php
            $developerLabel   = _('Developer');
            $isDeveloperPage  = $currentPage === 'developer-dashboard';
            $showDeveloperNav = $authHelper->isAuthenticated && $authHelper->hasRole('developer');
            ?>
            <li class="nav-item<?php echo $isDeveloperPage ? ' bg-info' : ''; ?><?php echo $showDeveloperNav ? '' : ' d-none'; ?>"
                id="topNavBar_Developer" data-requires-auth data-requires-role="developer">
                <a class="nav-link<?php echo $currentPage === 'developer-dashboard' ? ' active' : ''; ?>" href="./developer-dashboard.php"
                   title="<?php echo htmlspecialchars($developerLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-code me-1"></i><span class="d-lg-none d-xxl-inline"><?php echo $developerLabel; ?></span>
                </a>
            </li>
            <?php
            $adminLabel      = _('Admin');
            $isAdminOrEditor = $authHelper->hasRole('admin')
                || $authHelper->hasRole('calendar_editor')
                || $authHelper->hasRole('test_editor');
            $showAdminNav    = $authHelper->isAuthenticated && $isAdminOrEditor;
            ?>
            <li class="nav-item<?php echo $currentPage === 'admin-dashboard' ? ' bg-info' : ''; ?><?php echo $showAdminNav ? '' : ' d-none'; ?>"
                id="topNavBar_Admin" data-requires-auth data-requires-role="admin,calendar_editor,test_editor">
                <a class="nav-link<?php echo $currentPage === 'admin-dashboard' ? ' active' : ''; ?>" href="./admin-dashboard.php"
                   title="<?php echo htmlspecialchars($adminLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
                    <i class="fas fa-gear me-1"></i><span class="d-lg-none d-xxl-inline"><?php echo $adminLabel; ?></span>
                </a>
            </li>
        </ul>
    </div>
</nav>


<!-- Page Wrapper -->
<div id="layoutSidenav">

    <div id="layoutSidenav_nav">
        <!-- Sidebar -->
        <nav class="sb-sidenav accordion sb-sidenav-dark bg-gradient" id="accordionSidebar">
            <div class="sb-sidenav-menu">
                <div class="nav">
                    <!-- Sidebar - Brand -->
                    <div class="text-center lh-2 px-5 pt-2 sidebar-brand">
                        <a class="text-uppercase fs-6 fw-bold text-white text-decoration-none" href="/">
                            <?php echo _('Catholic Liturgical Calendar'); ?>
                        </a>
                    </div>

                    <?php if ($isAdminPage) : ?>
                        <?php
                        // Check if user has calendar-related roles
                        $sidebarHasCalendarRole = $authHelper->hasRole('admin')
                            || $authHelper->hasRole('calendar_editor')
                            || $authHelper->hasRole('test_editor');
                        ?>
                        <!-- Admin/Developer Sidebar -->
                        <?php if ($sidebarHasCalendarRole) : ?>
                            <a class="nav-link<?php echo $currentPage === 'admin-dashboard' ? ' active' : ''; ?>" href="admin-dashboard.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-tachometer-alt"></i>
                                <span><?php echo _('Dashboard'); ?></span>
                            </a>
                        <?php endif; ?>

                        <?php if ($authHelper->hasRole('admin')) : ?>
                            <a class="nav-link<?php echo $currentPage === 'admin-statistics' ? ' active' : ''; ?>" href="admin-statistics.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-chart-bar text-success"></i>
                                <span><?php echo _('Statistics'); ?></span>
                            </a>
                        <?php endif; ?>

                        <?php if ($authHelper->hasRole('developer')) : ?>
                            <a class="nav-link<?php echo $currentPage === 'developer-dashboard' ? ' active' : ''; ?>" href="developer-dashboard.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-code text-info"></i>
                                <span><?php echo _('Developer'); ?></span>
                            </a>
                        <?php endif; ?>

                        <?php if ($sidebarHasCalendarRole) : ?>
                            <div class="sb-sidenav-menu-heading text-white-50">
                                <?php echo _('General Roman Calendar'); ?>
                            </div>
                            <a class="nav-link<?php echo $currentPage === 'temporale' ? ' active' : ''; ?>" href="temporale.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-calendar-alt text-primary"></i>
                                <span><?php echo _('Temporale'); ?></span>
                            </a>
                            <a class="nav-link<?php echo $currentPage === 'sanctorale' ? ' active' : ''; ?>" href="sanctorale.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-book-open text-success"></i>
                                <span><?php echo _('Sanctorale'); ?></span>
                            </a>
                            <a class="nav-link<?php echo $currentPage === 'admin-decrees' ? ' active' : ''; ?>" href="admin-decrees.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-scroll text-warning"></i>
                                <span><?php echo _('Decrees'); ?></span>
                            </a>

                            <a class="nav-link<?php echo $currentPage === 'extending' ? ' active' : ''; ?>" href="extending.php">
                                <i class="sb-nav-link-icon fas fa-fw fa-sitemap text-info"></i>
                                <span><?php echo _('Particular Calendars'); ?></span>
                            </a>
                        <?php endif; // end $sidebarHasCalendarRole ?>

                        <?php if ($authHelper->hasRole('test_editor') || $authHelper->hasRole('admin') || $authHelper->isResourceAdmin()) : ?>
                        <div class="sb-sidenav-menu-heading text-white-50">
                            <?php echo _('Accuracy Tests'); ?>
                        </div>
                        <a class="nav-link<?php echo $currentPage === 'admin-tests' ? ' active' : ''; ?>" href="admin-tests.php">
                            <i class="sb-nav-link-icon fas fa-fw fa-vial text-info"></i>
                            <span><?php echo _('Test Definitions'); ?></span>
                        </a>
                        <?php endif; ?>

                        <hr class="sidebar-divider my-2">
                        <a class="nav-link" href="/">
                            <i class="sb-nav-link-icon fas fa-fw fa-arrow-left"></i>
                            <span><?php echo _('Back to Website'); ?></span>
                        </a>

                    <?php else : ?>
                    <!-- Main Website Sidebar -->
                    <a class="nav-link<?php echo in_array($currentPage, ['', 'index'], true) ? ' active' : '' ?>" href="/">
                        <i class="sb-nav-link-icon fas fa-fw fa-cross"></i>
                        <span><?php echo _('Home'); ?></span>
                    </a>

                    <div class="sb-sidenav-menu-heading<?php echo in_array($currentPage, ['', 'index'], true) ? ' text-white' : ''; ?>">
                        <?php echo 'API'; ?>
                    </div>
                    <a class="nav-link" href="/dist/">
                        <i class="sb-nav-link-icon fas fa-fw fa-folder"></i>
                        <span><?php echo _('Documentation'); ?></span>
                    </a>

                    <div class="sb-sidenav-menu-heading<?php echo in_array($currentPage, ['usage', 'examples', 'liturgyOfAnyDay'], true) ? ' text-white' : '' ?>">
                        <?php echo _('Examples of Usage'); ?>
                    </div>
                    <a class="nav-link<?php echo $currentPage === 'examples' ? ' active' : ''; ?>" href="usage.php#webCalendar">
                        <i class="sb-nav-link-icon fas fa-fw fa-folder"></i>
                        <span><?php echo _('Web calendar'); ?></span>
                    </a>
                    <a class="nav-link" href="usage.php#calSubscription">
                        <i class="sb-nav-link-icon fas fa-fw fa-folder"></i>
                        <span><?php echo _('Calendar subscription'); ?></span>
                    </a>
                    <a class="nav-link<?php echo $currentPage === 'easter' ? ' active' : ''; ?>" href="usage.php#datesOfEaster">
                        <i class="sb-nav-link-icon fas fa-fw fa-folder"></i>
                        <span><?php echo _('Dates of Easter'); ?></span>
                    </a>
                    <a class="nav-link<?php echo $currentPage === 'liturgyOfAnyDay' ? ' active' : ''; ?>" href="usage.php#liturgyOfTheDay">
                        <i class="sb-nav-link-icon fas fa-fw fa-folder"></i>
                        <span><?php echo _('Liturgy of the Day'); ?></span>
                    </a>

                        <?php // Access Requests page accessible via profile menu → Request Access ?>
                    <?php endif; ?>

                </div>
            </div>
            <div class="sb-sidenav-footer">
                <!-- Sidebar Toggler (Sidebar) -->
                <div class="text-center">
                    <button type="button" class="btn btn-secondary rounded-circle border-0 sidebarToggle" id="sidebarToggleB"><i class="fas fa-angle-left"></i></button>
                </div>
            </div>

        </nav>
    </div>
    <!-- End of Sidebar (layoutSidenav_nav) -->

    <!-- Content Wrapper -->
    <div id="layoutSidenav_content" class="pt-4">

        <!-- Main Content -->
        <main>
            <div class="container-fluid px-4">
