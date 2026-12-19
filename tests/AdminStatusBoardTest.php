<?php

declare(strict_types=1);

namespace LiturgicalCalendar\Frontend\Tests;

use PHPUnit\Framework\Attributes\CoversFunction;
use PHPUnit\Framework\TestCase;

require_once __DIR__ . '/../includes/admin-status-board.php';

/**
 * The status board shared by admin-applications.php and admin-changes.php: the
 * ids and classes their scripts (admin-applications.js, admin-changes.js) select on.
 */
#[CoversFunction('renderAdminStatusBoard')]
final class AdminStatusBoardTest extends TestCase
{
    private const STATUSES = [
        [ 'key' => 'pending',  'icon' => 'fa-clock',        'color' => 'warning',   'label' => 'Pending' ],
        [ 'key' => 'approved', 'icon' => 'fa-check-circle', 'color' => 'success',   'label' => 'Approved' ],
        [ 'key' => 'revoked',  'icon' => 'fa-ban',          'color' => 'secondary', 'label' => 'Revoked <now>' ]
    ];

    private \DOMXPath $xpath;

    protected function setUp(): void
    {
        ob_start();
        renderAdminStatusBoard(self::STATUSES, 'ApplicationsBody');
        $html = (string) ob_get_clean();

        $document = new \DOMDocument();
        $this->assertTrue($document->loadHTML('<!doctype html><html><body>' . $html . '</body></html>', LIBXML_NOERROR));
        $this->xpath = new \DOMXPath($document);
    }

    private function element(string $id): \DOMElement
    {
        $nodes = $this->xpath->query("//*[@id='{$id}']");
        $this->assertNotFalse($nodes);
        $this->assertCount(1, $nodes, "exactly one #{$id}");
        $element = $nodes->item(0);
        $this->assertInstanceOf(\DOMElement::class, $element);
        return $element;
    }

    public function testEveryStatusHasItsCountTabPanelAndBody(): void
    {
        foreach (self::STATUSES as $status) {
            $key = $status['key'];
            $this->element("{$key}Count");
            $this->assertSame("#{$key}-panel", $this->element("{$key}-tab")->getAttribute('data-bs-target'));
            $this->assertSame("{$key}-tab", $this->element("{$key}-panel")->getAttribute('aria-labelledby'));
            $this->element("{$key}ApplicationsBody");
        }
        $this->element('refreshBtn');
    }

    public function testOnlyTheFirstStatusIsActiveAndCarriesThePendingBadge(): void
    {
        $this->assertSame('nav-link active', $this->element('pending-tab')->getAttribute('class'));
        $this->assertSame('true', $this->element('pending-tab')->getAttribute('aria-selected'));
        $this->assertSame('tab-pane fade show active', $this->element('pending-panel')->getAttribute('class'));
        $this->assertSame('pending-tab', $this->element('pendingBadge')->parentNode?->attributes?->getNamedItem('id')?->nodeValue);

        $this->assertSame('nav-link', $this->element('approved-tab')->getAttribute('class'));
        $this->assertSame('false', $this->element('approved-tab')->getAttribute('aria-selected'));
        $this->assertSame('tab-pane fade', $this->element('approved-panel')->getAttribute('class'));
    }

    public function testCardsUseTheStatusColorAndOnlyTheLastHasNoBottomMargin(): void
    {
        $columns = $this->xpath->query("//div[contains(@class, 'row mb-4')]/div");
        $this->assertNotFalse($columns);
        $classes = [];
        foreach ($columns as $column) {
            $this->assertInstanceOf(\DOMElement::class, $column);
            $classes[] = $column->getAttribute('class');
        }
        $this->assertSame(['col-md-3 mb-3 mb-md-0', 'col-md-3 mb-3 mb-md-0', 'col-md-3'], $classes);

        $card = $this->element('approvedCount')->parentNode?->parentNode;
        $this->assertInstanceOf(\DOMElement::class, $card);
        $this->assertSame('card border-success h-100', $card->getAttribute('class'));
    }

    public function testLabelsAreEscaped(): void
    {
        $this->assertStringContainsString('Revoked <now>', $this->element('revoked-tab')->textContent);
        $this->assertSame(0, $this->xpath->query('//now')?->length);
    }
}
