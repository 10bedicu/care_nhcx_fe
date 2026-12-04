import { FC } from "react";

import ManageProvider from "@/components/manage-provider";
import { Facility } from "@/types/facility";

type FacilityHomeActionsProps = {
  facility: Facility;
  className?: string;
};

const FacilityHomeActions: FC<FacilityHomeActionsProps> = ({ facility }) => {
  return <ManageProvider facility={facility} />;
};

export default FacilityHomeActions;
