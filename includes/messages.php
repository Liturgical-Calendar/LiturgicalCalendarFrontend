<?php

/**
 * Centralized translation strings for extending.php and admin-decrees.php
 *
 * This file consolidates all gettext translations used across the calendar
 * definition pages to ensure consistency and easier maintenance.
 */

// phpcs:disable Generic.Files.LineLength

$messages = [
    // =========================================================================
    // Form field labels
    // =========================================================================
    /** translators: form field label for the unique identifier of a liturgical event */
    'EventKey'                                        => _('Event key'),
    /** translators: form field label for the name of a liturgical event */
    'Name'                                            => _('Name'),
    /** translators: form field label for the day of the month */
    'Day'                                             => _('Day'),
    /** translators: form field label for the month of the year */
    'Month'                                           => _('Month'),
    /** translators: form field label for liturgical color selection */
    'Liturgical color'                                => _('Liturgical color'),
    /** translators: form field label - first year a liturgical event takes effect */
    'Since'                                           => _('Since'),
    /** translators: form field label - last year a liturgical event is observed */
    'Until'                                           => _('Until'),
    /** translators: form field label for decree URL */
    'Decree URL'                                      => _('Decree URL'),
    /** translators: form field label for decree language mappings */
    'Decree Langs'                                    => _('Decree Language mappings'),
    /** translators: form field label for Roman Missal selection */
    'Missal'                                          => _('Missal'),
    /** translators: form field label for move event reason */
    'Reason'                                          => _('Reason (in favor of liturgical event)'),
    /** translators: form field label for why a calendar row (a patronage, a change of grade) exists */
    'Row reason'                                      => _('Reason'),
    /** translators: tooltip of the reason of a calendar row (a patronage, a change of grade); the sentence itself is written in English, and "(source not yet traced)" must stay in English */
    'Row reason info'                                 => _('One sentence, in English, on why this row exists. End it with "(source not yet traced)" when no source is known.'),
    /** translators: tooltip of the reason of a moved celebration */
    'Move reason info'                                => _('The celebration this move makes room for.'),
    /** translators: form field label, the celebration a moved celebration makes room for, chosen by its event key */
    'Makes room for'                                  => _('Makes room for (event key)'),
    /** translators: tooltip of the event key of the celebration a moved celebration makes room for */
    'Makes room for info'                             => _('The event key of the celebration this move makes room for. Leave it empty when the move makes room for no single celebration.'),
    /** translators: first option of the missal list of a moved celebration, when the move rests on a decree */
    'No missal'                                       => _('None: the move rests on a decree'),
    /** translators: column heading, the decree a calendar row rests on */
    'Decree'                                          => _('Decree'),
    /** translators: tooltip of the column of the decree a calendar row rests on */
    'Decree info'                                     => _('Who issued the decree the row rests on, and its protocol number or date. Leave the authority empty when there is none.'),
    /** translators: form field label, who issued the decree a calendar row rests on */
    'Decree authority'                                => _('Decree authority'),
    /** translators: tooltip of the authority of the decree a calendar row rests on */
    'Decree authority info'                           => _('Who issued the decree this row rests on. Leave it empty when there is none.'),
    /** translators: first option of the list of decree authorities: the row rests on no decree */
    'No decree'                                       => _('No decree'),
    /** translators: a decree authority: the Holy See, through the Dicastery for Divine Worship or the Congregations before it */
    'Decree authority dicastery'                      => _('Apostolic See (Dicastery for Divine Worship)'),
    /** translators: a decree authority */
    'Decree authority bishops_conference'             => _('Bishops\' Conference'),
    /** translators: a decree authority: the diocesan Bishop */
    'Decree authority local_ordinary'                 => _('Diocesan Bishop'),
    /** translators: form field label, the protocol number of a decree */
    'Decree protocol'                                 => _('Protocol number'),
    /** translators: tooltip of the protocol number of a decree */
    'Decree protocol info'                            => _('The protocol number as printed, without the "Prot. N." before it, e.g. 291/15.'),
    /** translators: form field label, the date of a decree */
    'Decree date'                                     => _('Decree date'),
    /** translators: tooltip of the date of a decree */
    'Decree date info'                                => _('YYYY, YYYY-MM or YYYY-MM-DD.'),
    /** translators: error when a protocol number or date is given for a decree without saying who issued it */
    'Decree authority required'                       => _('Choose who issued the decree, or empty its protocol number and date.'),
    /** translators: error when a decree names who issued it and nothing else */
    'Decree reference required'                       => _('Give the protocol number or the date of the decree.'),
    /** translators: error when a decree's protocol number or date was loaded for the celebration the row named before its key was changed */
    'Decree reference of another celebration'         => _('The reference of this decree was loaded for the celebration this row named before: give the protocol number or the date of the decree, or empty its authority.'),
    /** translators: error when a decree's protocol number starts with "Prot" */
    'Decree protocol invalid'                         => _('Enter the protocol number without the "Prot." before it.'),
    /** translators: error when a decree's date is not YYYY, YYYY-MM or YYYY-MM-DD */
    'Decree date invalid'                             => _('Enter the date as YYYY, YYYY-MM or YYYY-MM-DD.'),
    /** translators: error when a patronage, a change of grade or a move is saved without its reason */
    'Reason required'                                 => _('Enter the reason for this row.'),
    /** translators: error when a moved celebration names neither a missal nor a decree */
    'Move missal or decree required'                  => _('A move rests on a missal or a decree: choose a missal, or give the decree.'),
    /** translators: error under the reason of a diocese's patronal celebration */
    'Patron reason required'                          => _('Enter why this celebration is a patronal one.'),
    /** translators: error under the reason of a change to the grade of a celebration a diocesan calendar already has */
    'Property reason required'                        => _('Enter why the grade is changed.'),
    /** translators: form field label for timezone selection */
    'Timezone'                                        => _('Timezone'),
    /** translators: form field label for selecting JSON file in admin */
    'Select JSON file to manage'                      => _('Select JSON file to manage'),
    /** translators: form field label for selecting data source in admin */
    'Select data source'                              => _('Select data source'),
    /** translators: form field label for year the decree takes effect */
    'To take effect in the year'                      => _('To take effect in the year'),

    // =========================================================================
    // Notification titles (used in toastr notifications)
    // =========================================================================
    /** translators: notification title for successful operations */
    'Success'                                         => _('Success'),
    /** translators: notification title for failed operations */
    'Error'                                           => _('Error'),
    /** translators: notification title for warning messages */
    'Warning'                                         => _('Warning'),
    /** translators: notification title when a write was queued for review instead of being saved */
    'Pending Review'                                  => _('Pending review'),
    /** translators: notification title when translations are missing for a locale */
    'Missing Translations'                            => _('Missing Translations'),
    /** translators: note shown next to a disabled Save button of a diocesan or wider region calendar that has no events yet */
    'Add at least one liturgical event before saving' => _('Add at least one liturgical event before saving.'),

    // =========================================================================
    // Translation-related error messages
    // =========================================================================
    /** translators: error message when translations are missing. %s is the locale code (e.g., "en_US") */
    'Cannot proceed: translations missing for locale' => _('Cannot proceed: translations missing for locale %s'),
    /** translators: shown when a new national calendar's language cannot be used yet. %s is the locale code (e.g. "es_VE").
        "Officially supported" is a status a language reaches once all of these translations are complete. */
    'Locale not officially supported'                 => _('"%s" is not yet an officially supported locale: the translations of the General Roman Calendar, the Decrees and the Lectionary into this language are not complete. A national calendar can only be created in an officially supported locale.'),
    /** translators: shown when a new national calendar declares locales that cannot be used yet. %s is a comma-separated list of locale codes (e.g. "br_FR, oc_FR") */
    'Locales not officially supported'                => _('Not yet officially supported: %s. The translations of the General Roman Calendar, the Decrees and the Lectionary into these languages are not complete, so a new national calendar cannot declare them. Deselect them to save the calendar.'),
    /** translators: link to the page explaining how to contribute translations */
    'Help complete the translations'                  => _('Help complete the translations'),
    /** translators: appended in parentheses to a language in the list of a new national calendar's locales, when it cannot be selected yet */
    'Not yet available: translations incomplete'      => _('not yet available: translations incomplete'),
    /** translators: warning shown when most event names of the calendar being created are untranslated in its locale */
    'Event names mostly untranslated'                 => _('More than half of the event names have not been translated into this locale yet. Consider completing the translations before creating a new calendar.'),

    // =========================================================================
    // Write outcome messages (see assets/js/writeDisposition.js)
    // A write may be recorded as a change request awaiting review instead of being
    // applied to disk; the API says which in the response `disposition` field.
    // =========================================================================
    /** translators: %s is the change request batch id. The changes were queued for review, not saved */
    'writeSubmitted'                                  => _('Your changes were submitted for review as batch %s. Nothing has been saved yet.'),
    /** translators: %s is the change request batch id. The changes were approved but are not published yet */
    'writeApproved'                                   => _('Your changes were approved as batch %s and are queued for publication. They are not live yet.'),
    /** translators: %s is a comma separated list of change request batch ids folded into the current one */
    'writeSuperseded'                                 => _('Earlier pending submissions were folded into this one and no longer appear in your queue: %s'),
    /** translators: %s is the unrecognized outcome value the server sent */
    'writeUnknown'                                    => _('The server reported an unrecognized outcome (\'%s\') for these changes. Reload the page to check whether they were saved.'),
    /** translators: %s is a calendar identifier such as "nation/US" */
    'Calendar deleted'                                => _('Calendar \'%s\' was deleted successfully'),
    /** translators: %s is a diocese identifier such as "rome_it" */
    'Diocesan calendar deleted'                       => _('Diocesan Calendar \'%s\' was deleted successfully'),
    /** translators: shown when a save interrupted by a sign-in is not resumed, because another calendar was chosen meanwhile (what was saved before the interruption is reported separately); %1$s is the calendar the save was made for */
    'Save not resumed'                                => _('The save of calendar \'%1$s\' was not resumed: another calendar has been chosen since it was asked for.'),
    /** translators: shown when a delete interrupted by a sign-in is not resumed, because another calendar was chosen meanwhile; %1$s is the calendar confirmed for deletion */
    'Delete not resumed'                              => _('Calendar \'%1$s\' was not deleted: another calendar has been chosen since the deletion was confirmed.'),
    /** translators: confirmation shown after saving a national calendar */
    'National calendar saved'                         => _('National Calendar was created or updated successfully'),
    /** translators: confirmation shown after saving a wider region calendar */
    'Wider region saved'                              => _('Wider Region Calendar was created or updated successfully'),
    /** translators: %s = comma-separated locales, e.g. "en_CA, fr_CA". Shown to a national calendar editor viewing a wider region */
    'Wider region translations only'                  => _('You can edit this wider region\'s translations for: %s. Everything else is read-only.'),
    /** translators: shown to a national calendar editor with no locale of their own in the wider region */
    'Wider region no own translations'                => _('You can add your nation\'s languages to this wider region in the Locales list; everything else is read-only.'),
    /** translators: %s = comma-separated locales, e.g. "en_CA, fr_CA" */
    'Wider region translations saved'                 => _('The wider region\'s translations for %s were saved'),
    /** translators: shown when a national calendar editor saves a wider region with no translation they may write */
    'Wider region nothing to save'                    => _('There are no translations here that you may edit.'),

    // =========================================================================
    // Liturgical colors
    // =========================================================================
    /** translators: liturgical color - white */
    'white'                                           => _('white'),
    /** translators: liturgical color - red */
    'red'                                             => _('red'),
    /** translators: liturgical color - green */
    'green'                                           => _('green'),
    /** translators: liturgical color - purple/violet */
    'purple'                                          => _('purple'),
    /** translators: liturgical color - rose/pink */
    'rose'                                            => _('rose'),
    /** translators: liturgical color - morello (dark red), Ambrosian rite */
    'morello'                                         => _('morello'),
    /** translators: liturgical color - black, Ambrosian rite */
    'black'                                           => _('black'),

    // =========================================================================
    // Form row action titles (displayed as section headers)
    // =========================================================================
    /** translators: form row title for designating a Doctor of the Church */
    'Designate Doctor'                                => _('Designate Doctor of the Church'),
    /** translators: form row title for creating a new liturgical event */
    'New liturgical event'                            => _('New liturgical event'),
    /** translators: form row title for changing the name of a liturgical event */
    'Change name'                                     => _('Change name'),
    /** translators: form row title for changing the grade of a liturgical event */
    'Change grade'                                    => _('Change grade'),
    /** translators: form row title for changing name or grade */
    'Change name or grade'                            => _('Change name or grade'),
    /** translators: form row title for moving a liturgical event to a new date */
    'Move liturgical event'                           => _('Move liturgical event'),

    // =========================================================================
    // Button labels for diocesan calendar definitions
    // =========================================================================
    /** translators: button text for adding a solemnity in diocesan calendar */
    'Other Solemnity'                                 => _('Other Solemnity'),
    /** translators: button text for adding a feast in diocesan calendar */
    'Other Feast'                                     => _('Other Feast'),
    /** translators: button text for adding a memorial in diocesan calendar */
    'Other Memorial'                                  => _('Other Memorial'),
    /** translators: button text for adding an optional memorial in diocesan calendar */
    'Other Optional Memorial'                         => _('Other Optional Memorial'),

    // =========================================================================
    // Action button descriptions (longer text explaining what button does)
    // =========================================================================
    /** translators: button description for designating patron action */
    'PatronButton'                                    => _('Designate patron'),
    /** translators: button description for changing name or grade of existing event */
    'SetPropertyButton'                               => _('Change name or grade of existing liturgical event'),
    /** translators: button description for moving event to new date */
    'MoveEventButton'                                 => _('Move liturgical event to new date'),
    /** translators: button description for creating new liturgical event */
    'CreateEventButton'                               => _('Create new liturgical event'),
    /** translators: button description for designating Doctor of the Church */
    'MakeDoctorButton'                                => _('Designate Doctor of the Church from existing liturgical event'),

    // =========================================================================
    // Action button labels (actual text shown on buttons)
    // =========================================================================
    /** translators: button label for deleting a calendar */
    'DeleteCalendarButton'                            => _('Delete calendar'),
    /** translators: button label for removing existing data */
    'RemoveDataButton'                                => _('Remove existing data'),
    /** translators: button label for canceling an action */
    'CancelButton'                                    => _('Cancel'),
    /** translators: button label for setting a property */
    'SetPropertyLabel'                                => _('Set Property'),
    /** translators: button label for moving a liturgical event */
    'MoveLiturgicalEventLabel'                        => _('Move Liturgical Event'),
    /** translators: button label for creating a liturgical event */
    'CreateLiturgicalEventLabel'                      => _('Create Liturgical Event'),
    /** translators: button label for creating event from existing */
    'NewEventFromExistingButton'                      => _('New liturgical event from existing'),
    /** translators: button label for creating entirely new event */
    'NewEventExNovoButton'                            => _('New liturgical event ex novo'),
    /** translators: button label for adding a missal */
    'AddMissalButton'                                 => _('Add Missal'),
    /** translators: button label for adding language edition Roman Missal */
    'AddMissalEditionButton'                          => _('Add language edition Roman Missal'),
    /** translators: link text for reading a decree document */
    'ReadDecreeLink'                                  => _('Read the Decree'),
    /** translators: button label for adding a column in admin table */
    'AddColumnButton'                                 => _('Add Column'),
    /** translators: button label for saving data in admin */
    'SaveDataButton'                                  => _('Save data'),
    /** translators: button title for adding a decree */
    'AddDecreeButton'                                 => _('Add Decree'),

    // =========================================================================
    // Page titles
    // =========================================================================
    /** translators: page title for particular calendars */
    'Page title - Particular Calendars'               => _('General Roman Calendar - Particular Calendars'),
    /** translators: page title for decrees */
    'Page title - Decrees'                            => _('General Roman Calendar - Decrees'),
    /** translators: page title for admin tools */
    'Page title - Admin'                              => _('Administration tools'),

    // =========================================================================
    // Page headings and introductory text
    // =========================================================================
    /** translators: main heading for particular calendars page */
    'Particular Calendars heading'                    => _('Define Particular Calendars based on the General Roman Calendar'),
    /** translators: main heading for particular calendars page */
    'Particular Calendars wider region heading'       => _('Particular Calendars - Define Wider Region events'),
    /** translators: main heading for particular calendars page */
    'Particular Calendars national heading'           => _('Particular Calendars - Define a National Calendar'),
    /** translators: main heading for particular calendars page */
    'Particular Calendars diocesan heading'           => _('Particular Calendars - Define a Diocesan Calendar'),
    /** translators: main heading for decrees page */
    'Decrees heading'                                 => _('Refine the General Roman Calendar with Decrees of the Dicastery for Divine Worship and the Discipline of the Sacraments'),
    /** translators: main heading for admin page */
    'Admin heading'                                   => _('Liturgical Calendar project Administration tools'),
    /** translators: introductory paragraph about decrees */
    'Decrees intro'                                   => _('The Liturgical Calendar is based off of both published Roman Missals, and Decrees of the Dicastery for Divine Worship and the Discipline of the Sacraments. These Decrees can refine the data from the Roman Missals, adding or removing or changing liturgical events, or instructing on how to handle any possible coincidences between mandatory celebrations.'),
    /** translators: explanation about API endpoints for missals and decrees */
    'Decrees API endpoints'                           => _('Data for <b>Roman Missals</b> is handled by the <code>/missals</code> endpoint of the API, while data for <b>Decrees</b> is handled by the <code>/decrees</code> endpoint of the API.'),

    // =========================================================================
    // Extending page - How-to explanations
    // =========================================================================
    /** translators: explanation about hierarchy of particular calendars */
    'API_EXTEND_HOWTO_A0'                             => _('The <b>General Roman Calendar</b> serves as the foundation for <b>Particular Calendars</b>, which are established to meet the liturgical needs of a specific territory.'),
    /** translators: explanation about hierarchy of particular calendars */
    'API_EXTEND_HOWTO_A1'                             => _('These calendars follow a hierarchical structure: a <b>Diocesan calendar</b> inherits and adapts the data from its respective <b>National calendar</b>. Therefore, a National calendar must be defined before a Diocesan calendar can be established.'),
    /** translators: explanation about hierarchy of particular calendars */
    'API_EXTEND_HOWTO_A2'                             => sprintf(
        _('The first step in this process is ensuring the <b>General Roman Calendar</b> is available in the local language (see %s). When multiple nations share common liturgical celebrations—such as the patron of a <b>wider region</b> (e.g., a continent)—these events should be defined at the regional level. Data from the wider region is then automatically integrated into all National calendars within that jurisdiction.'),
        /** translators: link to translations page */
        '<a href="translations.php">' . _('Translations') . '</a>'
    ),
    /** translators: help text for diocesan group field */
    'DioceseGroupHelp'                                => _('If a group of dioceses decides to pool their Liturgical Calendar data, for example to print out one single yearly calendar with the data for all the dioceses in the group, the group can be defined or set here.'),

    // =========================================================================
    // Form section labels - Calendar types
    // =========================================================================
    /** translators: label for wider region calendar name field */
    'Wider Region'                                    => _('Wider Region'),
    /** translators: suffix appended to a prospective wider region's option label in the datalist */
    'not yet created'                                 => _('not yet created'),
    /** translators: error toast when a link from the particular calendars navigator names a calendar the form cannot open */
    'Calendar not found'                              => _('Calendar not found'),
    /** translators: error message when a wider region id typed by the user does not match the required shape */
    'Invalid wider region name'                       => _('A wider region id is one or more lowercase words (a–z) joined by hyphens, e.g. german-language-area.'),
    /** translators: heading of the wider region's label fields, one per language of the region */
    'Region name'                                     => _('Region name'),
    /** translators: hint under the wider region's label fields */
    'Wider region labels hint'                        => _('One name per language of the region. Languages without a name show the English one.'),
    /** translators: tooltip of a wider region label pre-filled from the region's UN M.49 / CLDR name */
    'Suggested from UN M.49 / CLDR'                   => _('Suggested from UN M.49 / CLDR'),
    /** translators: tooltip of a wider region label field that the user may not change */
    'Wider region labels whole region only'           => _('Only an editor of the whole wider region can change its names.'),
    /** translators: label of the list of wider regions a national calendar inherits from */
    'Wider regions'                                   => _('Wider regions'),
    /** translators: label for national calendar name field */
    'National Calendar'                               => _('National Calendar'),
    /** translators: label for diocesan calendar dependency */
    'Depends on national calendar'                    => _('Depends on national calendar'),
    /** translators: label for diocese name field */
    'Diocese'                                         => _('Diocese'),
    /** translators: label for diocesan group field */
    'Diocesan group'                                  => _('Diocesan group'),
    /** translators: label for locales selection */
    'Locales'                                         => _('Locales'),
    /** translators: label for current localization selection */
    'Current localization'                            => _('Current localization'),
    /** translators: label for published Roman Missals list */
    'Published Roman Missals'                         => _('Published Roman Missals'),

    // =========================================================================
    // Card/section headings
    // =========================================================================
    /** translators: card heading for creating wider region calendar */
    'Define a Calendar for a Wider Region'            => _('Define a Calendar for a Wider Region'),
    /** translators: card heading for creating national calendar */
    'Define a National Calendar'                      => _('Define a National Calendar'),
    /** translators: card heading for creating diocesan calendar */
    'Define a Diocesan Calendar'                      => _('Define a Diocesan Calendar'),
    /** translators: section heading for national calendar settings */
    'National calendar settings'                      => _('National calendar settings'),
    /** translators: heading of the list of the celebrations a diocese keeps as its patrons */
    'Patronal celebrations'                           => _('Patronal celebrations'),
    /** translators: help under the editable list of a diocese's patronal celebrations */
    'Patronal celebrations help'                      => _('The diocese keeps these celebrations of the General Roman Calendar or of the nation at a grade of its own, '
        . 'and may give them a title of its own in each language. Leave a title empty to keep the celebration\'s usual name.'),
    /** translators: help under the editable list of the patronal celebrations of a diocese of the Ambrosian rite */
    'Patronal celebrations help ambrosian'            => _('The diocese keeps these celebrations of the Ambrosian rite at a grade of its own, '
        . 'and may give them a title of its own in each language. Leave a title empty to keep the celebration\'s usual name.'),
    /** translators: introduces the list of which grade to give a diocese's patronal celebrations; the Table of Liturgical Days is the one in the General Norms for the Liturgical Year and the Calendar */
    'Patron grade guidance'                           => _('Which grade to choose, according to the Table of Liturgical Days:'),
    /** translators: an item of the list of which grade to give a diocese's patronal celebrations */
    'Patron grade principal diocese'                  => _('the principal patron of the diocese is kept as a feast;'),
    /** translators: an item of the list of which grade to give a diocese's patronal celebrations */
    'Patron grade principal place'                    => _('the principal patron of a place or city is kept as a solemnity;'),
    /** translators: an item of the list of which grade to give a diocese's patronal celebrations */
    'Patron grade secondary'                          => _('a secondary patron is kept as an obligatory memorial.'),
    /** translators: button that adds a celebration to a diocese's patronal celebrations */
    'Add patronal celebration'                        => _('Add patronal celebration'),
    /** translators: accessible label of the button that removes a row from a diocese's patronal celebrations */
    'Remove patronal celebration'                     => _('Remove patronal celebration'),
    /** translators: column heading in a diocese's patronal celebrations; %1$s is the name of a language */
    'Title in %1$s'                                   => _('Title in %1$s'),
    /** translators: error under the start year of a diocese's patronal celebration */
    'Patron since year invalid'                       => _('Enter a year from 1970 to 9999.'),
    /** translators: error under the end year of a diocese's patronal celebration */
    'Patron until year invalid'                       => _('Leave empty, or enter a year after the start year, up to 9999.'),
    /** translators: error when a celebration of a diocesan calendar would take the same name as one of its patronal celebrations */
    /** translators: shown when a name typed in an empty row of a saved diocesan calendar is a celebration the calendar already has */
    'Event key already in calendar'                   => _('This celebration is already in the calendar of the diocese: change its existing row instead.'),
    'Event key is a patron celebration'               => _('This celebration is already one of the patronal celebrations of the diocese: give it a title there, or remove it from them first.'),
    /** translators: error when a celebration of a diocesan calendar would take the same name as a celebration whose grade, common or name the diocese changes */
    'Event key has property changes'                  => _('The diocese already changes the grade, common or name of this celebration: change them there, or remove those changes first.'),
    /** translators: error when saving a diocesan calendar whose patronal celebrations have invalid years */
    'Patron rows invalid'                             => _('Correct the patronal celebrations marked in red before saving.'),
    /** translators: warning when the "Designate patron" pop-up, or the pop-up adding a change of grade, common or name, of a diocesan calendar cannot load the celebrations of the diocese's nation */
    'Patron candidates national unavailable'          => _('The celebrations of the nation could not be loaded: only those of the General Roman Calendar are offered.'),
    /** translators: warning when the "Designate patron" pop-up of an Ambrosian-rite diocesan calendar cannot load the celebrations of the Ambrosian rite */
    'Patron candidates ambrosian unavailable'         => _('The celebrations of the Ambrosian rite could not be loaded: no patron can be designated now. Try again later.'),
    /** translators: label of the input of the "Designate patron" pop-up, when it adds a patronal celebration to a diocesan calendar */
    'Choose a patron celebration'                     => _('Choose a celebration of the General Roman Calendar or of the nation'),
    /** translators: label of the input of the "Designate patron" pop-up, when it adds a patronal celebration to an Ambrosian-rite diocesan calendar */
    'Choose an Ambrosian patron celebration'          => _('Choose a celebration of the Ambrosian rite'),
    /** translators: error under the input of the "Designate patron" pop-up, or of the pop-up adding a change of grade, common or name, of a diocesan calendar, when the value is not one of those offered */
    'Patron celebration not in list'                  => _('Choose a celebration from the list.'),
    /** translators: placeholder of the input of the "Designate patron" pop-up of a diocesan calendar, while the celebrations it offers load */
    'Loading celebrations'                            => _('Loading the celebrations…'),
    /** translators: column heading, the celebration a patron row of a diocesan calendar names */
    'Celebration'                                     => _('Celebration'),
    /** translators: error when saving a diocesan calendar whose data could not be loaded in all its languages */
    'Calendar not loaded in this language'            => _('The calendar could not be loaded in all its languages, so it cannot be saved. Choose the language again, or reload the page.'),
    /** translators: column heading, the grade of a celebration */
    'Grade'                                           => _('Grade'),
    /** translators: column heading, or the name of a property of a celebration, its common or proper texts */
    'Common (or Proper)'                              => _('Common (or Proper)'),
    /** translators: heading of the list of the changes a diocesan calendar makes to celebrations it already has (their grade, common or name) */
    'Diocesan property changes'                       => _('Changes to existing celebrations'),
    /** translators: help under the heading of the editable list of the changes a diocesan calendar makes to celebrations it already has */
    'Diocesan property changes help'                  => _('The diocese may change the grade, the common or the name of a celebration it already keeps, from a year on, or for some years only.'),
    /** translators: button that adds a change to a celebration a diocesan calendar already has (its grade, common or name) */
    'Add a property change'                           => _('Add a change'),
    /** translators: accessible label of the button that removes a change to a celebration a diocesan calendar already has; %1$s is the name of the celebration, %2$s the property changed (grade, common or name) */
    'Remove property change (property)'               => _('Remove this change to %1$s (%2$s)'),
    /** translators: error under the start year of a change to a celebration a diocesan calendar already has */
    'Property since year invalid'                     => _('Enter a year from 1970 to 9999.'),
    /** translators: error under the end year of a change to a celebration a diocesan calendar already has */
    'Property until year invalid'                     => _('Leave empty, or enter a year after the start year, up to 9999.'),
    /** translators: error under the commons of a change to the common of a celebration a diocesan calendar already has */
    'Property common required'                        => _('Choose at least one common.'),
    /** translators: error under a title of a change to the name of a celebration a diocesan calendar already has, when it is empty in a language of the calendar */
    'Property title required'                         => _('Enter the name in this language.'),
    /** translators: error under the start year of a change to a celebration a diocesan calendar already has, when another change to the same property of the same celebration covers some of the same years */
    'Property change overlaps'                        => _('Another change to this property of the celebration covers some of these years.'),
    /** translators: note under the disabled names of a change to the name of a celebration of a diocesan calendar, when the diocese also keeps the celebration as a patronal celebration or as a celebration of its own with a date, whose name is the one saved */
    'Property name kept elsewhere'                    => _('The diocese also keeps this celebration as a patronal celebration or with a date of its own: the name given there is the one saved.'),
    /** translators: error when saving a diocesan calendar whose changes to existing celebrations are invalid */
    'Property changes invalid'                        => _('Correct the changes to existing celebrations marked in red before saving.'),
    /** translators: column heading in the list of the changes a diocesan calendar makes to existing celebrations: which property (grade, common or name) is changed */
    'Diocesan property'                               => _('Property'),
    /** translators: column heading in the list of the changes a diocesan calendar makes to existing celebrations: what the property is changed to */
    'Diocesan property value'                         => _('Value'),
    /** translators: label of the input of the pop-up that adds a change to a celebration of a diocesan calendar (its grade, common or name): the celebration to change */
    'Choose a celebration to change'                  => _('Choose a celebration to change'),
    /** translators: warning when the pop-up that adds a change to a celebration of an Ambrosian-rite diocesan calendar cannot load the celebrations of the Ambrosian rite */
    'Property candidates ambrosian unavailable'       => _('The celebrations of the Ambrosian rite could not be loaded: no change can be added now. Try again later.'),
    /** translators: heading for diocesan overrides section */
    'Diocesan overrides'                              => _('Diocesan overrides to the national calendar for …'),

    // =========================================================================
    // Liturgical feast setting labels
    // =========================================================================
    /** translators: label for Epiphany setting */
    'EPIPHANY'                                        => _('EPIPHANY'),
    /** translators: option for Epiphany on January 6 */
    'January 6'                                       => _('January 6'),
    /** translators: option for Epiphany on Sunday */
    'Sunday between January 2 and January 8'          => _('Sunday between January 2 and January 8'),
    /** translators: label for Ascension setting */
    'ASCENSION'                                       => _('ASCENSION'),
    /** translators: label for Corpus Christi setting */
    'CORPUS CHRISTI'                                  => _('CORPUS CHRISTI'),
    /** translators: label for Eternal High Priest setting */
    'ETERNAL HIGH PRIEST'                             => _('ETERNAL HIGH PRIEST'),
    /** translators: label for the national calendar's holy days of obligation setting */
    'HOLY DAYS OF OBLIGATION'                         => _('HOLY DAYS OF OBLIGATION'),
    /** translators: label for the setting that keeps the Assumption on its date or moves it to the Sunday after */
    'ASSUMPTION'                                      => _('ASSUMPTION'),
    /** translators: label for the setting that keeps All Saints on its date or moves it to the Sunday after */
    'ALL SAINTS'                                      => _('ALL SAINTS'),
    /** translators: option for the Assumption or All Saints: kept on its own date */
    'On its date'                                     => _('On its date'),
    /** translators: option for the Assumption or All Saints: kept on the Sunday after its date, unless the date is a Sunday */
    'On the Sunday after'                             => _('On the Sunday after'),
    /** translators: label for the setting that says where a national calendar moves its proper solemnity when it falls on a Sunday of Advent, Lent or Easter */
    'PROPER SOLEMNITY ON A SUNDAY'                    => _('PROPER SOLEMNITY ON A SUNDAY'),
    /** translators: option for a proper solemnity that falls on a Sunday of Advent, Lent or Easter */
    'To the Monday after'                             => _('To the Monday after'),
    /** translators: option for a proper solemnity that falls on a Sunday of Advent, Lent or Easter */
    'To the Saturday before'                          => _('To the Saturday before'),
    /** translators: label for the setting that gives the day of Holy Week on which the Chrism Mass is celebrated */
    'CHRISM MASS'                                     => _('CHRISM MASS'),
    /** translators: a day of Holy Week, option for the Chrism Mass */
    'Holy Thursday'                                   => _('Holy Thursday'),
    /** translators: a day of Holy Week, option for the Chrism Mass */
    'Holy Wednesday'                                  => _('Holy Wednesday'),
    /** translators: a day of Holy Week, option for the Chrism Mass */
    'Holy Tuesday'                                    => _('Holy Tuesday'),
    /** translators: a day of Holy Week, option for the Chrism Mass */
    'Holy Monday'                                     => _('Holy Monday'),
    /** translators: a holy day of obligation (Nativity of the Lord) */
    'Christmas'                                       => _('Christmas'),
    /** translators: a holy day of obligation */
    'Epiphany'                                        => _('Epiphany'),
    /** translators: a holy day of obligation */
    'Ascension'                                       => _('Ascension'),
    /** translators: a holy day of obligation */
    'Corpus Christi'                                  => _('Corpus Christi'),
    /** translators: a holy day of obligation (Solemnity of Mary, Mother of God, January 1) */
    'Mary, Mother of God'                             => _('Mary, Mother of God'),
    /** translators: a holy day of obligation */
    'Immaculate Conception'                           => _('Immaculate Conception'),
    /** translators: a holy day of obligation (Assumption of the Blessed Virgin Mary) */
    'Assumption'                                      => _('Assumption'),
    /** translators: a holy day of obligation (Saint Joseph, Spouse of the Blessed Virgin Mary) */
    'St. Joseph'                                      => _('St. Joseph'),
    /** translators: a holy day of obligation */
    'Sts. Peter and Paul, Apostles'                   => _('Sts. Peter and Paul, Apostles'),
    /** translators: a holy day of obligation */
    'All Saints'                                      => _('All Saints'),

    // =========================================================================
    // Carousel/tab labels for liturgical grades
    // =========================================================================
    /** translators: tab label for solemnities section */
    'Solemnities'                                     => _('Solemnities'),
    /** translators: tab label for feasts section */
    'Feasts'                                          => _('Feasts'),
    /** translators: tab label for memorials section */
    'Memorials'                                       => _('Memorials'),
    /** translators: tab label for optional memorials section */
    'Optional memorials'                              => _('Optional memorials'),

    // =========================================================================
    // Carousel section subtitles
    // =========================================================================
    /** translators: subtitle for defining solemnities */
    'Define the Solemnities'                          => _('Define the Solemnities'),
    /** translators: subtitle for defining feasts */
    'Define the Feasts'                               => _('Define the Feasts'),
    /** translators: subtitle for defining memorials */
    'Define the Memorials'                            => _('Define the Memorials'),
    /** translators: subtitle for defining optional memorials */
    'Define the Optional Memorials'                   => _('Define the Optional Memorials'),

    // =========================================================================
    // Diocesan calendar event row titles
    // =========================================================================
    /** translators: row title for principal patron solemnity */
    'Principal Patron(s)'                             => _('Principal Patron(s) of the Place, Diocese, Region, Province or Territory'),
    /** translators: row title for dedication of cathedral */
    'Dedication of the Cathedral'                     => _('Dedication of the Cathedral'),
    /** translators: row title for patron feast */
    'Patron(s)'                                       => _('Patron(s) of the Place, Diocese, Region, Province or Territory'),
    /** translators: row title for secondary patron memorial */
    'Secondary Patron(s)'                             => _('Secondary Patron(s) of the Place, Diocese, Region, Province or Territory'),
    /** translators: row title for local saints optional memorial */
    'Saints local veneration'                         => _('Saints whose veneration is local to the Place, Diocese, Region, Province or Territory'),

    // =========================================================================
    // Save button labels
    // =========================================================================
    /** translators: button to save wider region calendar data */
    'Save Wider Region Calendar Data'                 => _('Save Wider Region Calendar Data'),
    /** translators: button to save national calendar data */
    'Save National Calendar Data'                     => _('Save National Calendar Data'),
    /** translators: button to save diocesan calendar data */
    'Save Diocesan Calendar Data'                     => _('Save Diocesan Calendar Data'),

    // =========================================================================
    // Modal titles
    // =========================================================================
    /** translators: modal title for changing name or grade */
    'Modal - Change name or grade'                    => _('Change the name or grade of an existing liturgical event'),
    /** translators: modal title for moving event */
    'Modal - Move event'                              => _('Move a liturgical event to a new date'),
    /** translators: modal title for creating new event */
    'Modal - Create new event'                        => _('Create a new liturgical event'),
    /** translators: modal title for choosing missal */
    'Modal - Choose missal'                           => _('Choose from known Roman Missal language editions'),
    /** translators: modal title for deleting a diocesan calendar */
    'Modal - Delete diocesan calendar'                => _('Delete diocesan calendar'),

    // =========================================================================
    // Validation messages
    // =========================================================================
    /** translators: validation error when field is empty */
    'This value cannot be empty.'                     => _('This value cannot be empty.'),
    /** translators: validation error for unknown missal */
    'Missal not found'                                => _('This Missal is unknown to the Liturgical Calendar API. Please choose from a value in the list, or contact the curator of the API to have the Missal added to known language edition Missals.'),

    // =========================================================================
    // Warning/confirmation messages
    // =========================================================================
    /** translators: warning message when deleting a calendar */
    'If you choose'                                   => _('If you choose to delete this calendar, the liturgical events defined for the calendar and the corresponding index entries will be removed and no longer available in the client applications.'),

    // =========================================================================
    // Tooltip/help text
    // =========================================================================
    /** translators: tooltip explaining the first step in defining a national calendar */
    'Tooltip - National calendar first step'          => _('please keep in mind that the first step to creating a national calendar, is to translate the already existing calendar data into the correct language. This can be done on the LitCal translation server (see above for details)'),
    /** translators: help text shown when diocese input is disabled */
    'Select a national calendar first'                => _('Select a national calendar first to see available dioceses.'),
    /** translators: tooltip explaining the setting for a proper solemnity that falls on a Sunday */
    'Tooltip - Proper solemnity on a Sunday'          => _('Where this calendar moves a solemnity proper to it that falls on a Sunday of Advent, Lent or Easter, other than Palm Sunday and Easter Sunday (General Norms for the Liturgical Year and the Calendar, n. 5). Left empty, the calendar does not set it.'),
    /** translators: tooltip explaining the Chrism Mass setting */
    'Tooltip - Chrism Mass'                           => _('The Roman Missal places the Chrism Mass on Holy Thursday. Where it is hard for the clergy and people to gather with the bishop on that day, it may be celebrated on an earlier day of Holy Week, beside that day\'s own Mass. Left empty, it is Holy Thursday.'),
    'Tooltip - Diocesan Chrism Mass'                  => _('The Roman Missal places the Chrism Mass on Holy Thursday. Where it is hard for the clergy and people to gather with the bishop on that day, it may be celebrated on an earlier day of Holy Week, beside that day\'s own Mass. Left empty, the diocese keeps the day of the national calendar.'),
    /** translators: tooltip explaining the Eternal High Priest feast */
    'Tooltip - Eternal High Priest'                   => _('In 2012, Pope Benedict XVI gave faculty to the Episcopal Conferences to insert the Feast of Jesus Christ Eternal High Priest in their own liturgical calendars on the Thursday after Pentecost.'),
    /** translators: tooltip explaining published Roman Missals selection */
    'Tooltip - Published Roman Missals'               => _('if data from the Proper of Saints of a given Missal for this nation has already been incorporated into the main LitCal engine, you can choose the Missal from this list to associate it with this National Calendar (if the Missal is not in the list, it has not been incorporated into the LitCal engine)'),
    /** translators: tooltip explaining wider region association */
    /** translators: tooltip of the wider regions of a national calendar */
    'Tooltip - Wider regions association'             => _('The wider regions whose data this national calendar inherits. Only the wider regions that list this nation are offered.'),

    // =========================================================================
    // Navigation/accessibility labels
    // =========================================================================
    /** translators: screen reader text for previous button */
    'Previous'                                        => _('Previous'),
    /** translators: screen reader text for next button */
    'Next'                                            => _('Next'),
    /** translators: aria-label for diocesan calendar definition navigation */
    'Diocesan calendar definition'                    => _('Diocesan calendar definition'),

    // =========================================================================
    // Particular calendars navigator (extending.php without a choice, #66)
    // =========================================================================
    /** translators: navigator view toggle - only the calendars the user holds rights on */
    'Navigator - My calendars'                        => _('My calendars'),
    /** translators: navigator view toggle - every wider region, nation and diocese */
    'Navigator - Show all'                            => _('Show all'),
    /** translators: placeholder and label of the navigator's text filter on calendar names */
    'Navigator - Filter'                              => _('Filter'),
    /** translators: screen reader text of the empty status dot of a calendar that does not exist yet */
    'Navigator - Not yet created'                     => _('Not yet created'),
    /** translators: screen reader text of the filled status dot of a calendar that exists */
    'Navigator - Created'                             => _('Created'),
    /** translators: navigator action button - open an existing calendar in its form */
    'Navigator - Edit'                                => _('Edit'),
    /** translators: navigator action button - create a calendar that does not exist yet */
    'Navigator - Create'                              => _('Create'),
    /** translators: navigator action button - translate a wider region into the user's nation's language */
    'Navigator - Translate'                           => _('Translate'),
    /** translators: navigator action button - open the nation's Missal edition in the sanctorale editor. %1$s = the Missal ids, e.g. "IT_1983" */
    'Navigator - Proper of Saints'                    => _('Proper of Saints (%1$s)'),
    /** translators: navigator action button - ask for rights on a calendar */
    'Navigator - Request access'                      => _('Request access'),
    /** translators: note on a nation that has no national Missal edition */
    'Navigator - No national Missal data'             => _('No national Missal data: the national calendar alone defines it'),
    /** translators: why a diocese's Create button is disabled */
    'Navigator - nation-missing'                      => _('Create the national calendar first'),
    /** translators: navigator group of the nations that belong to no wider region */
    'Navigator - no-region'                           => _('Nations in no wider region'),
    /** translators: navigator group of the Ambrosian rite's diocesan calendars */
    'Navigator - ambrosian'                           => _('Ambrosian rite'),
    /** translators: label beside a diocese whose calendar follows the Ambrosian rite */
    'Ambrosian rite'                                  => _('Ambrosian rite'),
    /** translators: error shown under a nation when its list of dioceses could not be fetched */
    'Navigator - Could not load the dioceses'         => _('Could not load the dioceses'),
    /** translators: button to fetch the list of dioceses again */
    'Navigator - Retry'                               => _('Retry'),
    /** translators: "My calendars" view of a user who holds no rights on any calendar */
    'Navigator - Empty'                               => _('You have no particular calendars yet'),
    /** translators: button of the empty "My calendars" view, switching to "Show all" */
    'Navigator - Browse all calendars'                => _('Browse all calendars'),
    /** translators: screen reader label of the button that expands a nation. %1$s = the nation's name */
    'Navigator - Dioceses of'                         => _('Dioceses of %1$s'),
    /** translators: shown while a nation's dioceses are being fetched */
    'Navigator - Loading'                             => _('Loading…'),
    /** translators: shown when no calendar name matches the navigator's text filter */
    'Navigator - No match'                            => _('No calendars match the filter'),

    // =========================================================================
    // Breadcrumb above each particular calendar form (#66 Part 5)
    // =========================================================================
    /** translators: first, linked item of the breadcrumb above a particular calendar form; points back to the navigator hub */
    'Breadcrumb - Particular Calendars'               => _('Particular Calendars'),
];

// phpcs:enable Generic.Files.LineLength
