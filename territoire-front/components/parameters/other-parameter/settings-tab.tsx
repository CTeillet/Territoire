import { PublishersCountSection } from "@/components/parameters/other-parameter/publishers-count-section";
import { HousingSection } from "@/components/parameters/other-parameter/housing-section";
import { HousingSources } from "@/components/parameters/other-parameter/housing-sources";
import { DurationsSection } from "@/components/parameters/other-parameter/durations-section";
import { LateReminderMessage } from "@/components/parameters/other-parameter/late-reminder-message";
import { ReminderDelaySection } from "@/components/parameters/other-parameter/reminder-delay-section";
import { LateReportSection } from "@/components/parameters/other-parameter/late-report-section";
import {
  ParameterGroup,
  ParameterItem,
} from "@/components/parameters/other-parameter/parameter-group";

/** Onglet « Réglages » : règles de l'assemblée, réservées aux administrateurs et superviseurs. */
export default function SettingsTab() {
  return (
    <div className="space-y-6">
      <ParameterGroup title="Territoires">
        <ParameterItem title="Durées">
          <DurationsSection showTitle={false} />
        </ParameterItem>
        <ParameterItem title="Proclamateurs">
          <PublishersCountSection />
        </ParameterItem>
        <ParameterItem title="Estimation des logements">
          <HousingSection />
        </ParameterItem>
        <ParameterItem title="Sources des logements">
          <HousingSources />
        </ParameterItem>
      </ParameterGroup>

      <ParameterGroup title="Relances">
        <ParameterItem title="Message de relance">
          <LateReminderMessage showTitle={false} />
        </ParameterItem>
        <ParameterItem title="Délai avant une nouvelle relance">
          <ReminderDelaySection />
        </ParameterItem>
        <ParameterItem title="Récapitulatif des retards par e-mail">
          <LateReportSection showTitle={false} />
        </ParameterItem>
      </ParameterGroup>
    </div>
  );
}
