<?php

/**
 * Admin Application Management Page
 *
 * Allows administrators to view and manage developer application requests.
 * Administrators can approve, reject, or revoke applications from this page.
 */

include_once 'includes/common.php';
include_once 'includes/messages.php';

// Require authentication - redirect to home if not logged in
if (!$authHelper->isAuthenticated) {
    header('Location: index.php');
    exit;
}

// Check if user has admin role
$isAdmin = $authHelper->hasRole('admin');

// Redirect non-admins to dashboard
if (!$isAdmin) {
    header('Location: admin-dashboard.php');
    exit;
}

?>
<!doctype html>
<html lang="<?php echo htmlspecialchars($i18n->LOCALE, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>">
<head>
    <title><?php
        $applicationsTitle = _('Application Management');
        $calendarTitle     = _('Catholic Liturgical Calendar');
        echo htmlspecialchars($applicationsTitle, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
        echo ' - ';
        echo htmlspecialchars($calendarTitle, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    ?></title>
    <?php include_once('./layout/head.php'); ?>
</head>
<body class="sb-nav-fixed">
    <?php include_once('./layout/header.php'); ?>

    <h1 class="h3 mb-4 text-black" style="--bs-text-opacity: .6;">
        <i class="fas fa-cubes me-2"></i><?php echo htmlspecialchars(_('Application Management'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
    </h1>

    <?php
    include_once 'includes/admin-status-board.php';
    renderAdminStatusBoard([
        [ 'key' => 'pending',  'icon' => 'fa-clock',        'color' => 'warning',   'label' => _('Pending') ],
        [ 'key' => 'approved', 'icon' => 'fa-check-circle', 'color' => 'success',   'label' => _('Approved') ],
        [ 'key' => 'rejected', 'icon' => 'fa-times-circle', 'color' => 'danger',    'label' => _('Rejected') ],
        [ 'key' => 'revoked',  'icon' => 'fa-ban',          'color' => 'secondary', 'label' => _('Revoked') ]
    ], 'ApplicationsBody');
    ?>

    <div class="d-flex gap-2 mt-4">
        <a href="admin-dashboard.php" class="btn btn-outline-secondary" data-requires-auth>
            <i class="fas fa-arrow-left me-2"></i><?php echo htmlspecialchars(_('Back to Dashboard'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
        </a>
    </div>

    <!-- Review Modal -->
    <div class="modal fade" id="reviewModal" tabindex="-1" aria-labelledby="reviewModalLabel">
        <div class="modal-dialog">
            <div class="modal-content">
                <div class="modal-header">
                    <h5 class="modal-title" id="reviewModalLabel">
                        <i class="fas fa-cube me-2"></i><?php echo htmlspecialchars(_('Review Application'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </h5>
                    <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="<?php echo htmlspecialchars(_('Close'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>"></button>
                </div>
                <div class="modal-body">
                    <div id="applicationDetails">
                        <!-- Filled by JavaScript -->
                    </div>
                    <hr>
                    <div class="mb-3">
                        <label for="reviewNotes" class="form-label"><?php
                            $notesLabel    = _('Notes');
                            $optionalLabel = _('optional');
                            echo htmlspecialchars($notesLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                        ?> <span class="text-muted">(<?php
                            echo htmlspecialchars($optionalLabel, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
                        ?>)</span></label>
                        <?php $placeholder = _('Add notes about your decision...'); ?>
                        <textarea class="form-control" id="reviewNotes" rows="3"
                            placeholder="<?php echo htmlspecialchars($placeholder, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>"></textarea>
                    </div>
                    <div id="modalAlerts"></div>
                </div>
                <div class="modal-footer" id="modalFooter">
                    <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">
                        <i class="fas fa-times me-1"></i><?php echo htmlspecialchars(_('Cancel'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </button>
                    <button type="button" class="btn btn-danger d-none" id="rejectBtn" data-requires-auth>
                        <i class="fas fa-times-circle me-1"></i><?php echo htmlspecialchars(_('Reject'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </button>
                    <button type="button" class="btn btn-warning d-none" id="revokeBtn" data-requires-auth>
                        <i class="fas fa-ban me-1"></i><?php echo htmlspecialchars(_('Revoke'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </button>
                    <button type="button" class="btn btn-success d-none" id="approveBtn" data-requires-auth>
                        <i class="fas fa-check-circle me-1"></i><?php echo htmlspecialchars(_('Approve'), ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8'); ?>
                    </button>
                </div>
            </div>
        </div>
    </div>

    <!-- Config must be defined BEFORE footer.php which auto-loads admin-applications.js -->
    <script>
        window.AdminApplicationsConfig = {
            apiUrl: <?php echo json_encode($apiBaseUrl); ?>,
            i18n: {
                loading: <?php echo json_encode(_('Loading...')); ?>,
                noApplications: <?php echo json_encode(_('No applications found.')); ?>,
                noPendingApplications: <?php echo json_encode(_('No pending applications. All caught up!')); ?>,
                failedToLoad: <?php echo json_encode(_('Failed to load applications. Please try again later.')); ?>,
                processing: <?php echo json_encode(_('Processing...')); ?>,
                approveSuccess: <?php echo json_encode(_('Application approved successfully.')); ?>,
                rejectSuccess: <?php echo json_encode(_('Application rejected.')); ?>,
                revokeSuccess: <?php echo json_encode(_('Application revoked.')); ?>,
                failedToProcess: <?php echo json_encode(_('Failed to process request. Please try again.')); ?>,
                // Labels
                user: <?php echo json_encode(_('User')); ?>,
                application: <?php echo json_encode(_('Application')); ?>,
                description: <?php echo json_encode(_('Description')); ?>,
                website: <?php echo json_encode(_('Website')); ?>,
                created: <?php echo json_encode(_('Created')); ?>,
                status: <?php echo json_encode(_('Status')); ?>,
                actions: <?php echo json_encode(_('Actions')); ?>,
                review: <?php echo json_encode(_('Review')); ?>,
                reviewedBy: <?php echo json_encode(_('Reviewed By')); ?>,
                reviewedAt: <?php echo json_encode(_('Reviewed At')); ?>,
                reviewNotes: <?php echo json_encode(_('Review Notes')); ?>,
                // Status labels
                statusPending: <?php echo json_encode(_('Pending')); ?>,
                statusApproved: <?php echo json_encode(_('Approved')); ?>,
                statusRejected: <?php echo json_encode(_('Rejected')); ?>,
                statusRevoked: <?php echo json_encode(_('Revoked')); ?>,
                // Scope labels
                requestedScope: <?php echo json_encode(_('Requested Scope')); ?>,
                scopeRead: <?php echo json_encode(_('Read-only')); ?>,
                scopeWrite: <?php echo json_encode(_('Read & Write')); ?>
            }
        };
    </script>

    <?php include_once('./layout/footer.php'); ?>
</body>
</html>
