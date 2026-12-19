
// ============================================================
// SAFETY NET - the voice assistant must keep working even if the map cannot load
// ============================================================
(function startupSafetyNet() {
    // 1. If the map library (Leaflet) is missing (no internet, blocked site, preview app),
    //    use a harmless stand-in so the rest of the app - voice, GPS, directions - still runs.
    if (typeof L === "undefined") {
        window.__mapLibraryMissing = true;
        const toLatLng = c => Array.isArray(c) ? { lat: c[0], lng: c[1] } : (c && typeof c.lat === "number" ? c : { lat: 38.7225, lng: 35.4875 });
        const standIn = (coords) => {
            const state = { latlng: toLatLng(coords) };
            const self = new Proxy(state, {
                get(target, key) {
                    if (key === "then" || key === Symbol.toPrimitive) return undefined;
                    if (key === "getLatLng" || key === "getCenter") return () => target.latlng;
                    if (key === "setLatLng") return c => { target.latlng = toLatLng(c); return self; };
                    if (key === "hasLayer") return () => false;
                    if (key === "getBounds") return () => ({});
                    if (key === "getElement") return () => null;
                    return () => self;
                }
            });
            return self;
        };
        window.L = {
            map: () => standIn([38.7225, 35.4875]),
            marker: coords => standIn(coords),
            tileLayer: () => standIn(),
            geoJSON: () => standIn(),
            layerGroup: () => standIn(),
            polyline: () => standIn(),
            divIcon: () => ({})
        };
        const mapBox = document.getElementById("map");
        if (mapBox) {
            mapBox.textContent = "The map could not load (check your internet connection). Voice guidance still works.";
            mapBox.style.padding = "24px";
        }
    }

    // 2. A small line of checks, so a helper can see at a glance what is wrong.
    const check = document.createElement("p");
    check.id = "startupCheck";
    check.style.cssText = "font-size:.85rem;color:#526675;margin:8px 5%;word-break:break-word;";
    const anchor = document.querySelector(".voice-panel") || document.querySelector("main");
    if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(check, anchor);
    else document.body.prepend(check);

    const problems = [];
    function refreshCheck() {
        const secure = window.isSecureContext && location.protocol !== "file:";
        const recognition = !!(window.SpeechRecognition || window.webkitSpeechRecognition);
        const voiceList = ("speechSynthesis" in window && speechSynthesis.getVoices) ? speechSynthesis.getVoices() : [];
        const voices = voiceList.length + (voiceList.length ? " (" + [...new Set(voiceList.map(v => v.lang))].slice(0, 6).join(", ") + ")" : " (none found; the phone will use its default)");
        const parts = [
            "Secure page: " + (secure ? "yes" : "NO (microphone and location are blocked; open the https link)"),
            "Map: " + (window.__mapLibraryMissing ? "NOT loaded" : "loaded"),
            "Voice input: " + (recognition ? "supported" : "NOT supported (use Chrome, Edge or Safari)"),
            "Speech voices: " + voices
        ];
        check.textContent = "Check - " + parts.join(" | ") + (problems.length ? " | Error: " + problems.join("; ") : "");
    }
    refreshCheck();
    setTimeout(refreshCheck, 1500);
    if ("speechSynthesis" in window) speechSynthesis.addEventListener("voiceschanged", refreshCheck);
    window.addEventListener("error", event => {
        problems.push(String(event.message || "unknown").slice(0, 120));
        refreshCheck();
    });
})();


// ACCESSKAYSERI - MAP SETUP

// Initialize map centered on Kayseri
const map = L.map('map').setView([38.7225, 35.4875], 13);

// Map background tiles. The standard openstreetmap.org tile server shows "Access blocked" (error 403)
// for apps that do not follow its usage policy, so other providers are used instead. They show the
// same OpenStreetMap data. If one provider fails completely, the next one is tried automatically.
const tileProviders = [
    {
        url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
        options: {
            attribution: 'Tiles &copy; Esri &mdash; Source: Esri, DeLorme, NAVTEQ, USGS, and others',
            maxZoom: 19
        }
    },
    {
        url: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png',
        options: {
            attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>',
            subdomains: 'abcd',
            maxZoom: 19
        }
    }
];
let tileProviderIndex = 0;
let activeTileLayer = null;

function useTileProvider(index) {
    if (activeTileLayer) map.removeLayer(activeTileLayer);
    let errors = 0;
    let loaded = 0;
    const provider = tileProviders[index];
    const layer = L.tileLayer(provider.url, provider.options).addTo(map);
    activeTileLayer = layer;
    layer.on('tileload', () => { loaded += 1; });
    layer.on('tileerror', () => {
        errors += 1;
        // Switch only if this provider has not shown a single tile.
        if (layer === activeTileLayer && errors >= 6 && loaded === 0 && tileProviderIndex < tileProviders.length - 1) {
            tileProviderIndex += 1;
            console.warn('[AccessKayseri] map tiles failed, trying provider', tileProviderIndex);
            useTileProvider(tileProviderIndex);
        }
    });
}
useTileProvider(0);

// Make sure the map fills its box even if the page finished laying out after it was created.
window.addEventListener('load', () => map.invalidateSize());
window.addEventListener('resize', () => map.invalidateSize());
setTimeout(() => map.invalidateSize(), 500);

// Destination keys are shared with the HTML option values. Coordinates use
// Leaflet order: [latitude, longitude]. Keep routing and markers on this data.
const locations = {
    campus: {
        name: "AGÜ Sümer Campus",
        // OSM university feature point; the pedestrian router snaps this to
        // its nearest connected walking segment when GPS is unavailable.
        coords: [38.73835, 35.47488]
    },
    studentVillage: {
        name: "AGÜ Student Village",
        coords: [38.739818, 35.479079]
    },
    cumhuriyet: {
        name: "Cumhuriyet Square",
        coords: [38.722262, 35.487811]
    },
    hospital: {
        name: "Kayseri City Hospital",
        coords: [38.728584587743306, 35.47801383808813]
    },
    forum: {
        name: "Forum Kayseri",
        coords: [38.72306618012789, 35.496932852801265]
    }
};

const startingPointSelect = document.getElementById("startingPoint");

const ACCESSKAYSERI_BUILD = "field-observations-v23";

const UI_TEXT = {
    en: {
        pageTitle: "AccessKayseri | Accessible Navigation", languageLabel: "Language",
        languageTurkish: "Turkish", languageEnglish: "English",
        pageHeading: "Accessible walking navigation", plannerHeading: "Plan your route",
        startingPointLabel: "Starting point", startingPointHelp: "Choose a project location or use your current GPS location.", currentLocationOption: "My Current Location",
        startPointMarker: "Starting point: {location}", locationConflict: "Starting point and destination must be different.",
        chooseStartingPointError: "Please select a starting point.", startPointConfirmation: "You want to start from {location}. Is that right?",
        manualStartNotHere: "You are not close enough to the selected starting point to begin live navigation. Choose My Current Location or move to the selected starting point.",
        destinationRejected: "Okay. Tell me a different destination.", startPointRejected: "Okay. Tell me a different starting point.",
        startPointSelected: "Starting point set to {location}.", startPointNeedsDestination: "Now tell me where you want to go.",
        manualGpsGuidance: "GPS is unavailable. Use Next Step for manual directions.",
        speechVoiceLoading: "Loading voices available on this device…",
        speechVoiceUnavailable: "No voice for this language is available. Speech output is disabled to avoid using the wrong language voice.",
        navHome: "Home", navNavigation: "Navigation", navAbout: "About Us",
        heroSubtitle: "ACCESSIBLE MOBILITY FOR EVERYONE", heroTitle: "Explore Kayseri",
        heroTitleAccent: "Without Barriers", heroDescription: "Find your way with accessible routes and voice-guided navigation.",
        planRoute: "Plan Your Route", journeySubtitle: "YOUR JOURNEY STARTS HERE",
        selectDestinationPrompt: "Select a destination to explore Kayseri.", chooseDestination: "Choose your destination",
        selectLocation: "Select a location", destinationCampus: "AGÜ Sümer Campus",
        destinationStudentVillage: "AGÜ Student Village", destinationCumhuriyet: "Cumhuriyet Square",
        destinationHospital: "Kayseri City Hospital", destinationForum: "Forum Kayseri",
        voiceAssistantButton: "Voice Assistant", voiceButtonLabel: "Start voice command. Activate to control navigation using your voice.",
        voiceButtonStopLabel: "Stop voice listening. Activate to stop listening.",
        voiceAssistantHelp: "Tap anywhere on the screen, then speak one command. The microphone stops automatically afterward.",
        voiceAssistantListeningHelp: "Listening. Speak one command; the microphone stops automatically afterward.",
        voiceAssistantPreparing: "Preparing the assistant. Listening will begin in a moment. Tap the screen to skip ahead.",
        voiceAssistantReadyHelp: "Ready. Tap anywhere on the screen to speak a command.",
        tapToTalkLabel: "Tap anywhere on the screen to talk", tapToTalkOn: "Tap anywhere on the screen to talk is on.",
        tapToTalkOff: "Tap anywhere on the screen to talk is off. Use the Voice Assistant button.",
        voiceGoingTo: "Taking you to {destination}.",
        voiceModeHint: "Voice mode is on. Tap anywhere on the screen to talk.", voiceModeExit: "Turn off voice mode",
        findLocation: "Find My Location", showRoute: "Show Route", mapLabel: "Map of Kayseri",
        tutorialHeading: "How to use voice commands", tutorialDescription: "Tap anywhere on the screen, listen to the introduction, then speak. Tap the screen again for each new command. It does not listen continuously.",
        tutorialSummary: "Read voice command examples", playTutorial: "Play tutorial aloud",
        routeComparisonHeading: "Accessible Route Comparison", routeAlternatives: "Pedestrian route alternatives",
        voiceNavigationHeading: "Voice assistant and navigation", initialInstruction: "Choose a starting point and destination, then start navigation for spoken directions.",
        startNavigation: "Start Navigation", nextStep: "Next Step", repeat: "Repeat", stop: "Stop", noActiveNavigation: "No active navigation",
        statusSelectDestination: "Choose a starting point and destination to get started.",
        missionHeading: "Our Mission", missionText: "AccessKayseri aims to make urban mobility more accessible through digital maps and voice-guided navigation.",
        footerText: "AccessKayseri © 2026 | Accessible Mobility for Everyone",
        tutorialCommands: ["Take me to the hospital.", "Go to Student Village.", "Where am I?", "Repeat.", "Pause.", "Resume.", "Help.", "Cancel."],
        tutorialSpeech: "Tap anywhere on the screen, then say where you want to go, for example: Take me to the hospital. I will guide you from your current location. You can also ask where you are, repeat an instruction, pause, resume, ask for help, or cancel. Tap the screen again for each command.",
        intro: "Welcome to AccessKayseri. Tap the screen any time to talk to me. Where do you want to go? For example, say: Take me to the hospital.",
        assistantReady: "I’m listening. Go ahead.", listeningStopped: "I’ve stopped listening.", languageChanged: "Language changed.",
        micDenied: "Microphone permission was denied. You can enable microphone access in your browser settings.",
        recognitionUnavailable: "Your browser does not support voice commands.", speechUnavailable: "Your browser does not support spoken responses.",
        recognitionServiceDenied: "Speech recognition service permission was denied.", micUnavailable: "A microphone could not be found or is unavailable.",
        noSpeech: "I didn’t hear anything. Tap the screen and try again.", speechNetwork: "Speech recognition could not connect. Check your network and try again.",
        recognitionFailed: "Speech recognition could not start. Please try again.", micStartFailed: "The microphone could not start. Please try again.",
        speechFailed: "A spoken response could not be played. Check your device audio settings.",
        noCommand: "I didn’t understand. Where do you want to go? Say Student Village, Hospital, Forum Kayseri, or Cumhuriyet Square.", helpUnknown: "I didn’t understand. Say a place such as Hospital or Forum Kayseri, or say Help.",
        helpCommands: "Say where you want to go, for example: Take me to the hospital, or Go to Forum Kayseri. You can also say Where am I, Read all steps, Repeat, Next, Pause, Resume, Help, or Cancel. To start from another place, say Start from, then the place.",
        helpDestinationConfirm: "You’d like to go to {destination}. Is that right? Say Yes or No.",
        confirmPrompt: "Please say Yes or No.", destinationRejected: "Tamam, onu seçmeyeceğim. Nereye gitmek istersiniz?",
        destinationConfirmed: "Got it. I’ll find a walking route to {destination}.", routeReady: "I found a walking route. Distance {distance}. {time} Say Start when you’re ready.", routeReadyBasic: "I found a walking route. Say Start when you’re ready.",
        routeFailedVoice: "I could not calculate the route. Check your connection and try again.",
        noRepeat: "There is no previous instruction to repeat.", currentLocation: "Your current GPS coordinates are latitude {lat}, longitude {lon}.",
        locationUnavailableVoice: "I could not get your GPS location. Check location permission and use a secure connection.",
        startNeedsConfirmedRoute: "Choose or confirm the starting point and destination, then calculate the route.",
        startingNavigationVoice: "Starting navigation.", navigationPausedVoice: "Navigation paused. Say Resume to continue.",
        navigationNotActive: "Navigation is not currently active.", navigationAlreadyActive: "Navigation is already active.",
        noRouteToResume: "There is no route to resume. Choose a destination and calculate a route first.",
        navigationResumed: "Navigation resumed.", navigationCancelled: "Navigation cancelled.",
        stepReminder: "Step {current} of {total}.", straightFor: "Keep walking straight for {distance}{time}.", straightTime: ", about {duration}", straightTimeShort: ", less than a minute",
        upcomingTurn: "In {distance}, {instruction}", offRouteRecalculating: "You appear to be off the route. I’m finding a new walking route.",
        routeRecalculated: "I’ve found a new route from your current location.", offRouteRecalculationFailed: "I couldn’t find a new route. Navigation is paused. Please check your location and try again.",
        routeCorrectionLeft: "Go left to get back to the route.", routeCorrectionRight: "Go right to get back to the route.",
        routeCorrectionStraight: "Walk straight to get back to the route.",
        arrival: "You have arrived at {destination}.", arrivalGeneric: "You have arrived at your destination.", depart: "Start by heading{street}.",
        turnLeft: "Go left", turnRight: "Go right", straight: "Walk straight", slightLeft: "Go slightly left",
        slightRight: "Go slightly right", sharpLeft: "Go sharp left", sharpRight: "Go sharp right", uturn: "Turn around",
        along: " along {street}", turnOntoStreet: "{action} onto {street}.", continueOnStreet: "Continue along {street}.",
        mergeOntoStreet: "Merge onto {street}.", onRampStreet: "Take the ramp onto {street}.", offRampStreet: "Leave the ramp onto {street}.", roundabout: "At the roundabout, take the appropriate exit.",
        merge: "Merge onto the connecting path", fork: "Take the indicated fork", forkLeft: "Take the left fork", forkRight: "Take the right fork", forkStraight: "Take the path straight ahead", endOfRoad: "At the end of the path, turn",
        onRamp: "take the connecting ramp", offRamp: "leave the ramp", exitRoundabout: "take the appropriate roundabout exit",
        destinationSelected: "Destination selected: {destination}. Choose a starting point and select Show Route.",
        routeDisplayed: "Route {route} selected from {startingPoint} to {destination}.", routeLoading: "Calculating route…",
        chooseDestinationError: "Please select a destination first.", invalidDestination: "The selected destination is not configured correctly.",
        routeHttpError: "The routing service returned error {status}.", noRoute: "The walking router returned no route or access points.",
        snappedTooFar: "The walking router snapped too far from a selected pedestrian access point.",
        disconnectedRoute: "The walking router returned no complete route connected to both snapped access points.",
        routeError: "Could not calculate the route. Please try again.", routeComparisonNoData: "Not enough accessibility data to make a reliable recommendation.",
        returnedAlternatives: "The walking router returned {count} route alternative(s).",
        reliableRouteRecommendation: "Route {route} has the strongest complete recorded accessibility evidence. Current conditions still need on-site confirmation.",
        recommendedFromEvidence: "Best supported by complete data", routeFoundSpoken: "Walking route {route} is ready. Distance: {distance}. {time}",
        insufficientAccessibilityData: "Insufficient accessibility data", routeCoverageWarning: "Accessibility data coverage is {coverage}%. Reported points are not verification. Route safety has not been verified.",
        routeSafetyNotVerified: "Route safety has not been verified.", moreDetails: "More Details", scoreInterpretation: "The score summarizes recorded data. A score of 100/100 does not certify that a route is safe or accessible.",
        scoringWeights: "Scoring weights", distanceNormalization: "Distance is normalized among the returned alternatives. Unknown conditions are not treated as safe.",
        routeEvidenceDetails: "Accessibility evidence and verification", reportedRampCount: "Reported ramps", accessibilityCoverage: "Accessibility data coverage",
        selectRouteShort: "Select route {route}", reportedRampDetails: "{count} reported ramp point(s), not independently verified. Verified ramp audits: {verified}.",
        reportedCrossingDetails: "{count} reported crossing point(s), not independently verified. Verified crossing audits: {verified}.",
        reportedUnderpassDetails: "{count} reported underpass point(s); steps and step-free access are unverified.",
        obstacleAuditDetails: "{count} verified obstacle record(s). {status}", verifiedAuditCounts: "Verified ramp audits: {ramps}. Crossing audits: {crossings}. Sidewalk audits: {sidewalks}.",
        reportedWarningList: "Reported route observations", noReportedWarnings: "No reported observation pins were found near this route.",
        verifiedObstacleRecords: "Verified obstacle records", noVerifiedObstacleRecords: "No verified obstacle records are available. Absence of records does not confirm that a route is obstacle-free.",
        verifiedAuditFacts: "Verified route audit records", noVerifiedAuditFacts: "No complete verified accessibility audit is available for this route.",
        coverageSummary: "{coverage}% data coverage", routeNotRecommended: "No route is recommended because accessibility data is insufficient.",
        scoreWeights: "Weights: distance 15%, ramp accessibility 20%, stairs and obstacles 30%, pedestrian crossings 20%, sidewalks 15%.",
        distanceScale: "Distance is normalized across these alternatives (shortest 100, longest 0). The score is the weighted average of measured distance and complete verified category audits.",
        unknownNotSafe: "Unknown conditions are not treated as safe.", reportedUnverified: "Warning points within 25 m of a route are project-reported and unverified.",
        highestProvisional: "The highest provisional score is highlighted, but no route is recommended.",
        selectedRouteSummary: "Selected Route {route}: score {score}/100 with {coverage}% complete weighted data coverage.",
        routeCard: "Route {route}", highestScore: "Highest score", highestProvisionalScore: "Highest provisional score",
        selectThisRoute: "Select this route", selectRouteLabel: "Select Route {route}, distance {distance}, accessibility score {score} out of 100, data coverage {coverage} percent",
        distance: "Distance", estimatedTime: "Estimated walking time", routerEstimate: "routing-engine estimate", accessibilityScore: "Accessibility score",
        completeEvidence: "complete evidence", provisional: "provisional", knownRamps: "Known ramps",
        reportedPins: "{count} project-reported pin(s), unverified; suitability unknown. Verified route audit entries: {verified}.",
        knownStairsObstacles: "Known stairs or obstacles", verifiedObstacleCount: "{count} verified obstacle record(s).",
        obstaclePenalty: "Penalty applied from the worst verified condition.", noVerifiedObstacleAudit: "No verified obstacle survey; absence is unknown.",
        noObstacleFound: "A complete verified audit recorded no obstacle on this route.",
        underpassPoints: "{count} project-reported underpass entrance/exit point(s); steps and step-free access are unverified.",
        pedestrianCrossings: "Pedestrian crossings", crossingConditionUnknown: "Crossing condition unknown. Verified audit entries: {verified}.",
        verifiedSidewalks: "Verified sidewalk audit entries", sidewalkAuditNote: "These entries contribute only when they cover the full route.", noSidewalkAudit: "No verified sidewalk condition is recorded.",
        missingInfo: "Missing accessibility information", noMissingInfo: "No weighted category is missing from verified evidence.",
        findLocationStatus: "Finding your location…", locationFound: "Your location has been found.",
        locationSecureError: "Location requires a secure connection. Open this site over HTTPS or localhost.", locationUnsupported: "Location is not supported by your browser.",
        locationDenied: "Location permission was denied. Allow location access and try again.",
        locationStillSearching: "Still looking for your location. Please wait.",
        whereToGo: "Where do you want to go?",
        youAreOn: "You are on {place}.",
        youAreNear: "You are near {place}.",
        locationNoName: "I found your position, but I could not get the street name.",
        nearestKnown: "The nearest place I know is {name}, about {distance} away.",
        locationAccuracyNote: "This position is accurate to about {meters} meters.",
        routeSummaryStart: "Route to {destination}. Distance {distance}. {time}",
        allStepsIntro: "Here are all the steps.",
        stepNumber: "Step {n}.",
        noRouteYet: "There is no route yet. Say where you want to go.",
        speechNotPlaying: "This phone did not play the spoken voice. Turn the volume up, and make sure a text-to-speech voice is installed (Settings, then Accessibility or Language, then Text-to-speech).",
        locationApproximate: "I could only find your approximate location, about {meters} meters. Directions may be less precise. Move to an open area if you can.",
        locationTooImprecise: "I could only find a very rough location, about {meters} meters. Please go outside or turn on GPS in your device settings, then try again.",
        locationUnavailableHint: "Your device could not find its position. Turn on location services and GPS in your device settings, move to an open area, and try again.",
        gpsWeakSignal: "GPS signal is weak. Keep walking carefully, or move to a more open area.", locationTimeout: "Could not get your location in time. Please try again.",
        locationGenericError: "Could not get your location. Check your connection and try again.",
        navigationStarted: "Navigation started.", navigationStopped: "Navigation stopped.",
        destinationReached: "Destination reached", stepProgress: "Step {current} of {total}",
        voiceGuidanceFailed: "Voice guidance could not start. Check your browser audio and mute settings.",
        voiceGuidanceUnavailable: "This browser does not support voice guidance. You can still use written directions.",
        warningRamp: "Ramp", warningCrossing: "Pedestrian crossing", warningUnderpassEntrance: "Underpass entrance", warningUnderpassExit: "Underpass exit",
        warningOutsideCrossing: "Crossing outside surveyed route", warningSignalizedCrossing: "Signalized pedestrian crossing",
        warningOutsideSignalizedCrossing: "Signalized crossing outside surveyed route",
        warningUncontrolledCrossing: "Uncontrolled pedestrian crossing", warningCurbTransition: "Sloped sidewalk edge",
        warningTactileGuidance: "Tactile pedestrian guidance", warningPedestrianOnly: "Pedestrian-only section",
        warningOutsideCrossingDescription: "A crossing used from the left side; it was not used during the route survey and is outside the surveyed route.",
        warningSignalizedCrossingDescription: "Traffic signalized pedestrian crossing. Sloped transitions were reported at both sidewalk edges.",
        warningOutsideSignalDescription: "Traffic lights are present; crossing from the left side was reported. This crossing was not used during the route survey and is outside it.",
        warningUncontrolledCrossingDescription: "No marked crossing or traffic signal. People cross without traffic control. Sloped transitions were reported at both sidewalk edges.",
        warningCurbTransitionDescription: "Reported crossing point at the sidewalk edge with a sloped transition.",
        warningUncontrolledNoRampDescription: "Uncontrolled crossing. No traffic control or slope/ramp was observed at this crossing.",
        warningTactileGuidanceDescription: "Beyond the associated crossing, yellow tactile lines and textured yellow paving were reported, leading toward the Forum Kayseri Boyner entrance. Exact guidance start and entrance coordinates were not collected.",
        warningPedestrianOnlyDescription: "The associated yellow-marked pedestrian section was reported as closed to vehicles. This observation has no separately collected coordinates.",
        warningObservedReported: "Project-reported field observation; not independently verified.",
        segmentStart: "Segment start", segmentEnd: "Segment end", noExactCoordinates: "No exact coordinates were collected for this observation.",
        surveyClassificationLabel: "Survey classification", surveyClass_outside_surveyed_route: "Outside the surveyed route",
        surveyClass_on_surveyed_route: "On the surveyed route", surveyClass_uncontrolled_crossing: "Uncontrolled crossing",
        surveyClass_reported_curb_transition: "Reported curb transition",
        warningStatus: "Reported, not independently verified", observed: "Observed", latitude: "Latitude", longitude: "Longitude",
        campusStartingPoint: "AGÜ Sümer Campus — Starting Point", currentLocationPopup: "Your current location",
        routeDefaultStatus: "Choose a starting point and destination to get started.", gettingLocation: "Getting your current location…",
        rampAccessibilityLabel: "Ramp accessibility", stairsObstaclesLabel: "Stairs and obstacles",
        crossingAccessibilityLabel: "Pedestrian crossings", sidewalkAccessibilityLabel: "Sidewalk accessibility",
        weightedCoverage: "weighted data coverage", reportedCrossingPins: "project-reported, unverified pin(s); verified audit entries: {verified}.",
        distanceUnitKm: "km", distanceUnitM: "m", minuteUnit: "min", hourUnit: "hr", spokenMinuteUnit: "minutes", spokenHourUnit: "hours", spokenTimeEstimate: "Estimated walking time is {duration}.",
        warningRampVoice: "Reported ramp point ahead. Its condition has not been verified.",
        warningCrossingVoice: "Reported crossing point ahead. Check before crossing; conditions are unverified.",
        warningUnderpassVoice: "Reported underpass point ahead. Access conditions are unverified.",
        warningSignalizedVoice: "Signalized pedestrian crossing ahead. Please check traffic before crossing. The reported curb transitions have not been independently verified.",
        warningUncontrolledVoice: "Uncontrolled pedestrian crossing ahead. There is no marked crossing or traffic signal. Please be careful.",
        warningCurbTransitionVoice: "Reported sloped sidewalk edge ahead. Its condition has not been independently verified.",
        warningTactileVoice: "Beyond this crossing, yellow tactile guidance paving was reported. Follow the yellow guidance lines. The exact start point was not recorded.",
        warningPedestrianOnlyVoice: "A pedestrian-only section was reported beyond this crossing. The section has not been independently verified."
    },
    tr: {
        pageTitle: "AccessKayseri | Erişilebilir Navigasyon", languageLabel: "Dil",
        languageTurkish: "Türkçe", languageEnglish: "İngilizce",
        pageHeading: "Erişilebilir yaya navigasyonu", plannerHeading: "Rotanızı planlayın",
        startingPointLabel: "Başlangıç noktası", startingPointHelp: "Proje konumlarından birini veya mevcut GPS konumunuzu seçin.", currentLocationOption: "Mevcut Konumum",
        startPointMarker: "Başlangıç noktası: {location}", locationConflict: "Başlangıç noktası ve hedef aynı konum olamaz.",
        chooseStartingPointError: "Lütfen bir başlangıç noktası seçin.", startPointConfirmation: "{location} konumundan başlamak istiyorsunuz. Doğru mu?",
        manualStartNotHere: "Canlı navigasyonu başlatmak için seçtiğiniz başlangıç noktasına yeterince yakın değilsiniz. Mevcut Konumum'u seçin veya başlangıç noktasına gidin.",
        destinationRejected: "Tamam. Lütfen başka bir hedef söyleyin.", startPointRejected: "Tamam. Lütfen başka bir başlangıç noktası söyleyin.",
        startPointSelected: "Başlangıç noktası {location} olarak ayarlandı.", startPointNeedsDestination: "Şimdi gitmek istediğiniz yeri söyleyin.",
        manualGpsGuidance: "GPS kullanılamıyor. Yönergeleri elle ilerletmek için Sonraki Adım düğmesini kullanın.",
        speechVoiceLoading: "Cihazınızdaki sesler yükleniyor…",
        speechVoiceUnavailable: "Bu dil için kullanılabilir bir ses yok. Yanlış dilde ses kullanılmaması için sesli yanıt kapatıldı.",
        navHome: "Ana Sayfa", navNavigation: "Navigasyon", navAbout: "Hakkımızda",
        heroSubtitle: "HERKES İÇİN ERİŞİLEBİLİR ULAŞIM", heroTitle: "Kayseri’yi Keşfedin",
        heroTitleAccent: "Engelsizce", heroDescription: "Erişilebilir rotalar ve sesli yönlendirmeyle yolunuzu bulun.",
        planRoute: "Rota Planla", journeySubtitle: "YOLCULUĞUNUZ BURADA BAŞLIYOR",
        selectDestinationPrompt: "Kayseri’yi keşfetmek için bir hedef seçin.", chooseDestination: "Hedefinizi seçin",
        selectLocation: "Bir konum seçin", destinationCampus: "AGÜ Sümer Kampüsü",
        destinationStudentVillage: "AGÜ Öğrenci Köyü", destinationCumhuriyet: "Cumhuriyet Meydanı",
        destinationHospital: "Kayseri Devlet Hastanesi", destinationForum: "Forum Kayseri",
        voiceAssistantButton: "Sesli Asistan", voiceButtonLabel: "Sesli komut başlat. Navigasyonu sesinizle kontrol etmek için etkinleştirin.",
        voiceButtonStopLabel: "Sesli dinlemeyi durdur. Dinlemeyi durdurmak için etkinleştirin.",
        voiceAssistantHelp: "Ekranın herhangi bir yerine dokunun, sonra bir komut söyleyin. Mikrofon komuttan sonra otomatik olarak durur.",
        voiceAssistantListeningHelp: "Sizi dinliyorum. Bir komut söyleyin; mikrofon komuttan sonra otomatik olarak durur.",
        voiceAssistantPreparing: "Asistan hazırlanıyor. Birazdan dinlemeye başlayacağım. Atlamak için ekrana dokunun.",
        voiceAssistantReadyHelp: "Hazır. Komut vermek için ekranın herhangi bir yerine dokunun.",
        tapToTalkLabel: "Konuşmak için ekranın herhangi bir yerine dokun", tapToTalkOn: "Ekrana dokunarak konuşma açık.",
        tapToTalkOff: "Ekrana dokunarak konuşma kapalı. Sesli Asistan düğmesini kullanın.",
        voiceGoingTo: "{destination} konumuna yönlendiriyorum.",
        voiceModeHint: "Sesli mod açık. Konuşmak için ekranın herhangi bir yerine dokunun.", voiceModeExit: "Sesli modu kapat",
        findLocation: "Konumumu Bul", showRoute: "Rotayı Göster", mapLabel: "Kayseri haritası",
        tutorialHeading: "Sesli komutlar nasıl kullanılır?", tutorialDescription: "Ekranın herhangi bir yerine dokunup tanıtımı dinleyin, sonra konuşun. Her yeni komut için ekrana yeniden dokunun. Sürekli dinleme yapılmaz.",
        tutorialSummary: "Sesli komut örneklerini oku", playTutorial: "Kullanım bilgisini sesli dinle",
        routeComparisonHeading: "Erişilebilir Rota Karşılaştırması", routeAlternatives: "Yaya rota alternatifleri",
        voiceNavigationHeading: "Sesli asistan ve navigasyon", initialInstruction: "Başlangıç noktanızı ve hedefinizi seçip sesli yönergeler için navigasyonu başlatın.",
        startNavigation: "Navigasyonu Başlat", nextStep: "Sonraki Adım", repeat: "Tekrar Et", stop: "Durdur", noActiveNavigation: "Etkin navigasyon yok",
        statusSelectDestination: "Başlamak için başlangıç noktası ve hedef seçin.",
        missionHeading: "Misyonumuz", missionText: "AccessKayseri, dijital haritalar ve sesli navigasyonla şehir içi ulaşımı daha erişilebilir kılmayı amaçlar.",
        footerText: "AccessKayseri © 2026 | Herkes İçin Erişilebilir Ulaşım",
        tutorialCommands: ["Beni hastaneye götür.", "Öğrenci Köyü’ne git.", "Neredeyim?", "Tekrar et.", "Durdur.", "Devam et.", "Yardım.", "İptal et."],
        tutorialSpeech: "Ekranın herhangi bir yerine dokunun, sonra gitmek istediğiniz yeri söyleyin. Örneğin: Beni hastaneye götür. Mevcut konumunuzdan size yol göstereceğim. Neredeyim, Tekrar et, Durdur, Devam et, Yardım veya İptal et de diyebilirsiniz. Her komut için ekrana yeniden dokunun.",
        intro: "AccessKayseri’ye hoş geldiniz. Benimle konuşmak için istediğiniz zaman ekrana dokunun. Nereye gitmek istiyorsunuz? Örneğin: Beni hastaneye götür.",
        assistantReady: "Sizi dinliyorum. Buyurun.", listeningStopped: "Dinlemeyi durdurdum.", languageChanged: "Dil değiştirildi.",
        micDenied: "Mikrofon izni verilmedi. Tarayıcı ayarlarınızdan mikrofon iznini açabilirsiniz.",
        recognitionUnavailable: "Tarayıcınız sesli komut özelliğini desteklemiyor.", speechUnavailable: "Tarayıcınız sesli yanıtları desteklemiyor.",
        recognitionServiceDenied: "Ses tanıma hizmetine izin verilmedi.", micUnavailable: "Mikrofon bulunamadı veya kullanılamıyor.",
        noSpeech: "Sizi duyamadım. Ekrana dokunup tekrar deneyin.", speechNetwork: "Ses tanıma bağlantısı kurulamadı. Ağınızı kontrol edip tekrar deneyin.",
        recognitionFailed: "Ses tanıma başlatılamadı. Lütfen yeniden deneyin.", micStartFailed: "Mikrofon başlatılamadı. Lütfen yeniden deneyin.",
        speechFailed: "Sesli yanıt oynatılamadı. Cihazınızın ses ayarlarını kontrol edin.",
        noCommand: "Anlayamadım. Nereye gitmek istiyorsunuz? Öğrenci Köyü, Hastane, Forum Kayseri veya Cumhuriyet Meydanı deyin.", helpUnknown: "Anlayamadım. Hastane veya Forum Kayseri gibi bir yer söyleyin ya da Yardım deyin.",
        helpCommands: "Gitmek istediğiniz yeri söyleyin; örneğin: Beni hastaneye götür veya Forum Kayseri’ye git. Neredeyim, Tüm adımlar, Tekrar et, Sonraki, Durdur, Devam et, Yardım veya İptal et de diyebilirsiniz. Başka bir yerden başlamak için Başlangıç noktam deyip yeri söyleyin.",
        helpDestinationConfirm: "{destination} konumuna gitmek istiyorsunuz. Doğru mu? Evet ya da Hayır deyin.",
        confirmPrompt: "Lütfen Evet ya da Hayır deyin.", destinationRejected: "Tamam, bu hedefi seçmiyorum. Lütfen gitmek istediğiniz yeri söyleyin.",
        destinationConfirmed: "Tamam. {destination} için yürüme rotasını buluyorum.", routeReady: "Bir yürüme rotası buldum. Mesafe {distance}. {time} Hazır olduğunuzda Başlat deyin.", routeReadyBasic: "Bir yürüme rotası buldum. Hazır olduğunuzda Başlat deyin.",
        routeFailedVoice: "Rota hesaplanamadı. Bağlantınızı kontrol edip tekrar deneyin.",
        noRepeat: "Tekrarlanacak önceki bir yönerge yok.", currentLocation: "Mevcut GPS konumunuz: enlem {lat}, boylam {lon}.",
        locationUnavailableVoice: "GPS konumunuz alınamadı. Konum iznini ve güvenli bağlantıyı kontrol edin.",
        startNeedsConfirmedRoute: "Önce başlangıç noktanızı ve hedefinizi seçip onaylayın, ardından rotanın hesaplanmasını bekleyin.",
        startingNavigationVoice: "Navigasyon başlatılıyor.", navigationPausedVoice: "Navigasyon duraklatıldı. Sürdürmek için Devam et deyin.",
        navigationNotActive: "Navigasyon şu anda etkin değil.", navigationAlreadyActive: "Navigasyon zaten etkin.",
        noRouteToResume: "Sürdürülecek rota yok. Önce bir hedef seçip rota hesaplayın.",
        navigationResumed: "Navigasyon sürdürülüyor.", navigationCancelled: "Navigasyon iptal edildi.",
        stepReminder: "Adım {current}, toplam {total}.", straightFor: "{distance} boyunca düz yürümeye devam edin{time}.", straightTime: ", yaklaşık {duration}", straightTimeShort: ", bir dakikadan az",
        upcomingTurn: "{distance} sonra {instruction}", offRouteRecalculating: "Rotadan uzaklaşmış görünüyorsunuz. Yeni bir yürüme rotası buluyorum.",
        routeRecalculated: "Mevcut konumunuzdan yeni bir rota buldum.", offRouteRecalculationFailed: "Yeni bir rota bulamadım. Navigasyon duraklatıldı. Konumunuzu kontrol edip yeniden deneyin.",
        routeCorrectionLeft: "Rotaya dönmek için sola gidin.", routeCorrectionRight: "Rotaya dönmek için sağa gidin.",
        routeCorrectionStraight: "Rotaya dönmek için düz yürüyün.",
        arrival: "{destination} konumuna ulaştınız.", arrivalGeneric: "Hedefinize ulaştınız.", depart: "Başlangıç noktasından{street} ilerleyin.",
        turnLeft: "Sola gidin", turnRight: "Sağa gidin", straight: "Düz yürüyün", slightLeft: "Hafif sola gidin",
        slightRight: "Hafif sağa gidin", sharpLeft: "Keskin sola gidin", sharpRight: "Keskin sağa gidin", uturn: "Geri dönün",
        along: " {street} boyunca", turnOntoStreet: "{direction}, {street} yolunu izleyin.", continueOnStreet: "{street} boyunca düz devam edin.",
        mergeOntoStreet: "{street} yoluna katılın.", onRampStreet: "Rampayı kullanarak {street} yoluna girin.", offRampStreet: "Rampadan {street} yoluna çıkın.", roundabout: "Dönel kavşakta uygun çıkışı kullanın.",
        destinationSelected: "Seçilen hedef: {destination}. Başlangıç noktası seçip Rotayı Göster düğmesini kullanın.",
        routeDisplayed: "{startingPoint} konumundan {destination} hedefine {route}. rota seçildi.", routeLoading: "Rota hesaplanıyor…",
        chooseDestinationError: "Lütfen önce bir hedef seçin.", invalidDestination: "Seçilen hedef doğru şekilde yapılandırılmamış.",
        routeHttpError: "Rota hizmeti {status} hatası verdi.", noRoute: "Yaya yönlendirme hizmeti rota veya erişim noktası döndürmedi.",
        snappedTooFar: "Yaya yönlendirme hizmeti seçilen erişim noktasından çok uzakta bir noktaya bağlandı.",
        disconnectedRoute: "Yönlendirme hizmeti, bağlanan erişim noktaları arasında tam bir rota döndürmedi.",
        routeError: "Rota hesaplanamadı. Lütfen yeniden deneyin.", routeComparisonNoData: "Güvenilir bir öneri yapmak için yeterli erişilebilirlik verisi yok.",
        returnedAlternatives: "Yaya yönlendirme hizmeti {count} rota alternatifi döndürdü.",
        reliableRouteRecommendation: "{route}. rota, tam kaydedilmiş erişilebilirlik verilerinde en güçlü desteğe sahip. Güncel koşullar yerinde kontrol edilmelidir.",
        recommendedFromEvidence: "Tam verilerle en güçlü destek", routeFoundSpoken: "{route}. yürüme rotası hazır. Mesafe: {distance}. {time}",
        insufficientAccessibilityData: "Erişilebilirlik verisi yetersiz", routeCoverageWarning: "Erişilebilirlik verisi kapsamı % {coverage}. Bildirilen noktalar doğrulanmış değildir. Rota güvenliği doğrulanmamıştır.",
        routeSafetyNotVerified: "Rota güvenliği doğrulanmamıştır.", moreDetails: "Daha Fazla Bilgi", scoreInterpretation: "Puan, kaydedilmiş verileri özetler. 100/100 puan rotanın güvenli veya erişilebilir olduğunu kanıtlamaz.",
        scoringWeights: "Puanlama ağırlıkları", distanceNormalization: "Mesafe, döndürülen alternatifler arasında ölçeklenir. Bilinmeyen koşullar güvenli kabul edilmez.",
        routeEvidenceDetails: "Erişilebilirlik verisi ve doğrulama", reportedRampCount: "Bildirilen rampalar", accessibilityCoverage: "Erişilebilirlik verisi kapsamı",
        selectRouteShort: "{route}. rotayı seç", reportedRampDetails: "{count} bildirilmiş rampa noktası; bağımsız olarak doğrulanmadı. Doğrulanmış rampa incelemesi: {verified}.",
        reportedCrossingDetails: "{count} bildirilmiş yaya geçidi noktası; bağımsız olarak doğrulanmadı. Doğrulanmış geçit incelemesi: {verified}.",
        reportedUnderpassDetails: "{count} bildirilmiş alt geçit noktası; basamaklar ve basamaksız erişim doğrulanmadı.",
        obstacleAuditDetails: "{count} doğrulanmış engel kaydı. {status}", verifiedAuditCounts: "Doğrulanmış rampa incelemesi: {ramps}. Geçit incelemesi: {crossings}. Kaldırım incelemesi: {sidewalks}.",
        reportedWarningList: "Bildirilen rota gözlemleri", noReportedWarnings: "Bu rotanın yakınında bildirilmiş gözlem noktası yok.",
        verifiedObstacleRecords: "Doğrulanmış engel kayıtları", noVerifiedObstacleRecords: "Doğrulanmış engel kaydı yok. Kayıt olmaması rotada engel bulunmadığını doğrulamaz.",
        verifiedAuditFacts: "Doğrulanmış rota inceleme kayıtları", noVerifiedAuditFacts: "Bu rota için eksiksiz doğrulanmış erişilebilirlik incelemesi yok.",
        coverageSummary: "% {coverage} veri kapsamı", routeNotRecommended: "Erişilebilirlik verisi yetersiz olduğu için rota önerilmiyor.",
        scoreWeights: "Ağırlıklar: mesafe %15, rampa erişilebilirliği %20, merdiven ve engeller %30, yaya geçitleri %20, kaldırımlar %15.",
        distanceScale: "Mesafe alternatifler arasında ölçeklenir (en kısa 100, en uzun 0). Puan, ölçülen mesafe ile tam doğrulanmış kategori incelemelerinin ağırlıklı ortalamasıdır.",
        unknownNotSafe: "Bilinmeyen koşullar güvenli kabul edilmez.", reportedUnverified: "Rotanın 25 metre yakınındaki uyarı noktaları ekip tarafından bildirilmiştir, bağımsız olarak doğrulanmamıştır.",
        highestProvisional: "En yüksek geçici puan vurgulanır; ancak rota önerisi yapılmaz.",
        selectedRouteSummary: "Seçilen {route}. rota: {score}/100 puan, tam ağırlıklı veri kapsamı % {coverage}.",
        routeCard: "{route}. Rota", highestScore: "En yüksek puan", highestProvisionalScore: "En yüksek geçici puan",
        selectThisRoute: "Bu rotayı seç", selectRouteLabel: "{route}. rotayı seç. Mesafe {distance}, erişilebilirlik puanı 100 üzerinden {score}, veri kapsamı yüzde {coverage}",
        distance: "Mesafe", estimatedTime: "Tahmini yürüme süresi", routerEstimate: "yönlendirme hizmeti tahmini", accessibilityScore: "Erişilebilirlik puanı",
        completeEvidence: "tam veri", provisional: "geçici", knownRamps: "Bilinen rampalar",
        reportedPins: "{count} ekip bildirimi, bağımsız olarak doğrulanmadı; uygunluğu bilinmiyor. Doğrulanmış rota incelemesi: {verified}.",
        knownStairsObstacles: "Bilinen merdiven veya engeller", verifiedObstacleCount: "{count} doğrulanmış engel kaydı.",
        obstaclePenalty: "En olumsuz doğrulanmış koşula göre ceza uygulandı.", noVerifiedObstacleAudit: "Doğrulanmış engel incelemesi yok; engel bulunmadığı bilinmiyor.",
        noObstacleFound: "Tam doğrulanmış incelemede bu rotada engel kaydedilmedi.",
        underpassPoints: "{count} ekip tarafından bildirilmiş alt geçit giriş/çıkış noktası; basamaklar ve basamaksız erişim doğrulanmamıştır.",
        pedestrianCrossings: "Yaya geçitleri", crossingConditionUnknown: "Geçit koşulları bilinmiyor. Doğrulanmış inceleme: {verified}.",
        verifiedSidewalks: "Doğrulanmış kaldırım incelemesi", sidewalkAuditNote: "Bu kayıtlar yalnızca tüm rotayı kapsıyorsa puana katılır.", noSidewalkAudit: "Doğrulanmış kaldırım koşulu kaydı yok.",
        missingInfo: "Eksik erişilebilirlik bilgisi", noMissingInfo: "Doğrulanmış veride eksik ağırlıklı kategori yok.",
        findLocationStatus: "Konumunuz bulunuyor…", locationFound: "Konumunuz bulundu.",
        locationSecureError: "Konum için güvenli bağlantı gerekir. Siteyi HTTPS veya localhost üzerinden açın.", locationUnsupported: "Tarayıcınız konum özelliğini desteklemiyor.",
        locationDenied: "Konum izni verilmedi. Tarayıcı ayarlarından konum iznini açıp tekrar deneyin.",
        locationStillSearching: "Konumunuz hâlâ aranıyor. Lütfen bekleyin.",
        whereToGo: "Nereye gitmek istiyorsunuz?",
        youAreOn: "{place} üzerindesiniz.",
        youAreNear: "{place} yakınındasınız.",
        locationNoName: "Konumunuzu buldum ama sokak adını alamadım.",
        nearestKnown: "Bildiğim en yakın yer {name}, yaklaşık {distance} uzaklıkta.",
        locationAccuracyNote: "Bu konum yaklaşık {meters} metre hassasiyetle bulundu.",
        routeSummaryStart: "{destination} için rota. Mesafe {distance}. {time}",
        allStepsIntro: "İşte tüm adımlar.",
        stepNumber: "Adım {n}.",
        noRouteYet: "Henüz bir rota yok. Nereye gitmek istediğinizi söyleyin.",
        speechNotPlaying: "Bu telefon sesli yanıtı çalmadı. Sesi açın ve bir metin okuma sesinin kurulu olduğundan emin olun (Ayarlar, sonra Erişilebilirlik veya Dil, sonra Metin okuma).",
        locationApproximate: "Konumunuzu yalnızca yaklaşık olarak, yaklaşık {meters} metre hassasiyetle bulabildim. Yönergeler daha az kesin olabilir. Mümkünse açık bir alana geçin.",
        locationTooImprecise: "Yalnızca çok kaba bir konum bulabildim, yaklaşık {meters} metre. Lütfen dışarı çıkın veya cihaz ayarlarından GPS’i açın, sonra tekrar deneyin.",
        locationUnavailableHint: "Cihazınız konumunu bulamadı. Cihaz ayarlarından konum hizmetlerini ve GPS’i açın, açık bir alana geçin ve tekrar deneyin.",
        gpsWeakSignal: "GPS sinyali zayıf. Dikkatle yürümeye devam edin veya daha açık bir alana geçin.", locationTimeout: "Konumunuz zamanında alınamadı. Lütfen tekrar deneyin.",
        locationGenericError: "Konumunuz alınamadı. Bağlantınızı kontrol edip tekrar deneyin.",
        navigationStarted: "Navigasyon başladı.", navigationStopped: "Navigasyon durduruldu.",
        destinationReached: "Hedefe ulaşıldı", stepProgress: "Adım {current}/{total}",
        voiceGuidanceFailed: "Sesli yönlendirme başlatılamadı. Tarayıcı sesini ve sessiz ayarlarını kontrol edin.",
        voiceGuidanceUnavailable: "Bu tarayıcı sesli yönlendirmeyi desteklemiyor. Yazılı yönergeleri kullanabilirsiniz.",
        warningRamp: "Rampa", warningCrossing: "Yaya geçidi", warningUnderpassEntrance: "Alt geçit girişi", warningUnderpassExit: "Alt geçit çıkışı",
        warningOutsideCrossing: "İncelenen rota dışındaki geçit", warningSignalizedCrossing: "Işıklı yaya geçidi",
        warningOutsideSignalizedCrossing: "İncelenen rota dışındaki ışıklı geçit",
        warningUncontrolledCrossing: "Kontrolsüz yaya geçidi", warningCurbTransition: "Eğimli kaldırım kenarı",
        warningTactileGuidance: "Dokunsal yaya yönlendirmesi", warningPedestrianOnly: "Yalnızca yayalara açık bölüm",
        warningOutsideCrossingDescription: "Soldan geçmek için kullanılan bir geçit; rota incelemesinde kullanılmadı ve incelenen rotanın dışında kaldı.",
        warningSignalizedCrossingDescription: "Trafik ışıklı yaya geçidi. Her iki kaldırım kenarında eğimli geçiş bulunduğu bildirildi.",
        warningOutsideSignalDescription: "Trafik ışıkları var; soldan geçiş bildirildi. Bu geçit rota incelemesinde kullanılmadı ve incelenen rotanın dışında.",
        warningUncontrolledCrossingDescription: "İşaretli yaya geçidi ve trafik ışığı yok. Yayalar trafik kontrolü olmadan geçiyor. İki kaldırım kenarında eğimli geçiş bildirildi.",
        warningCurbTransitionDescription: "Kaldırım kenarında, eğimli geçiş olduğu bildirilen yaya geçiş noktası.",
        warningUncontrolledNoRampDescription: "Kontrolsüz geçiş. Bu noktada trafik kontrolü veya eğim/rampa gözlemlenmedi.",
        warningTactileGuidanceDescription: "İlişkili geçidin ilerisinde, Forum Kayseri Boyner girişine doğru uzanan sarı dokunsal çizgiler ve dokulu sarı taşlar bildirildi. Yönlendirmenin başlangıcı ve girişin tam koordinatları alınmadı.",
        warningPedestrianOnlyDescription: "İlişkili sarı işaretli yaya bölümünün araçlara kapalı olduğu bildirildi. Bu gözlem için ayrıca koordinat alınmadı.",
        warningObservedReported: "Proje ekibinin bildirdiği saha gözlemi; bağımsız olarak doğrulanmadı.",
        segmentStart: "Kesit başlangıcı", segmentEnd: "Kesit bitişi", noExactCoordinates: "Bu gözlem için tam koordinat alınmadı.",
        surveyClassificationLabel: "Saha sınıflandırması", surveyClass_outside_surveyed_route: "İncelenen rotanın dışında",
        surveyClass_on_surveyed_route: "İncelenen rota üzerinde", surveyClass_uncontrolled_crossing: "Kontrolsüz geçiş",
        surveyClass_reported_curb_transition: "Bildirilen kaldırım geçişi",
        warningStatus: "Ekip bildirimi; bağımsız doğrulanmadı", observed: "Gözlem tarihi", latitude: "Enlem", longitude: "Boylam",
        campusStartingPoint: "AGÜ Sümer Kampüsü — Başlangıç noktası", currentLocationPopup: "Mevcut konumunuz",
        routeDefaultStatus: "Başlamak için başlangıç noktası ve hedef seçin.", gettingLocation: "Mevcut konumunuz alınıyor…",
        rampAccessibilityLabel: "Rampa erişilebilirliği", stairsObstaclesLabel: "Merdivenler ve engeller",
        crossingAccessibilityLabel: "Yaya geçitleri", sidewalkAccessibilityLabel: "Kaldırım erişilebilirliği",
        weightedCoverage: "ağırlıklı veri kapsamı", reportedCrossingPins: "proje tarafından bildirilen, doğrulanmamış nokta; doğrulanmış inceleme kaydı: {verified}.",
        distanceUnitKm: "km", distanceUnitM: "m", minuteUnit: "dk", hourUnit: "sa", spokenMinuteUnit: "dakika", spokenHourUnit: "saat", spokenTimeEstimate: "Tahmini yürüme süresi {duration}.",
        merge: "Bağlantı yoluna katılın", fork: "Ayrımda belirtilen yolu izleyin", forkLeft: "Soldaki ayrımı izleyin", forkRight: "Sağdaki ayrımı izleyin", forkStraight: "Düz ilerleyen yolu izleyin",
        endOfRoad: "yolun sonunda dönün", onRamp: "bağlantı rampasını kullanın", offRamp: "rampadan çıkın",
        exitRoundabout: "dönel kavşakta uygun çıkışı kullanın",
        warningRampVoice: "Bildirilen rampa noktası yaklaşıyor. Koşulları doğrulanmamıştır.",
        warningCrossingVoice: "Bildirilen yaya geçidi noktası yaklaşıyor. Geçmeden önce kontrol edin; koşullar doğrulanmamıştır.",
        warningUnderpassVoice: "Bildirilen alt geçit noktası yaklaşıyor. Erişim koşulları doğrulanmamıştır.",
        warningSignalizedVoice: "Işıklı yaya geçidi yaklaşıyor. Lütfen karşıya geçmeden önce trafiği kontrol edin. Bildirilen kaldırım geçişleri bağımsız olarak doğrulanmamıştır.",
        warningUncontrolledVoice: "Kontrolsüz yaya geçidi yaklaşıyor. İşaretli geçit veya trafik ışığı yok. Lütfen dikkatli olun.",
        warningCurbTransitionVoice: "Bildirilen eğimli kaldırım kenarı yaklaşıyor. Durumu bağımsız olarak doğrulanmamıştır.",
        warningTactileVoice: "Bu geçidin ilerisinde sarı dokunsal yönlendirme taşları bildirildi. Sarı yönlendirme çizgilerini izleyin. Başlangıç noktası kaydedilmedi.",
        warningPedestrianOnlyVoice: "Bu geçidin ilerisinde yalnızca yayalara açık bir bölüm bildirildi. Bu bölüm bağımsız olarak doğrulanmadı."
    }
};

let selectedLanguage = "en";
try {
    const savedLanguage = localStorage.getItem("accessKayseriLanguage");
    // The app now always opens in English on every device; the saved choice is still stored but no longer forces another language.
    void savedLanguage;
} catch (_) {
    // Storage can be disabled; English remains the default.
}
function t(key, values = {}) {
    const template = UI_TEXT[selectedLanguage]?.[key] ?? UI_TEXT.en[key] ?? key;
    return typeof template === "string"
        ? template.replace(/\{(\w+)\}/g, (_, name) => values[name] ?? "")
        : template;
}

function getDestinationLabel(key) {
    const labelKeys = {
        campus: "destinationCampus", studentVillage: "destinationStudentVillage",
        cumhuriyet: "destinationCumhuriyet", hospital: "destinationHospital", forum: "destinationForum"
    };
    return t(labelKeys[key] || "destinationForum");
}

function warningTypeLabel(type) {
    const keys = {
        Ramp: "warningRamp", "Pedestrian Crossing": "warningCrossing",
        "Underpass Entrance": "warningUnderpassEntrance", "Underpass Exit": "warningUnderpassExit",
        "Outside Survey Crossing": "warningOutsideCrossing", "Outside Signalized Crossing": "warningOutsideSignalizedCrossing",
        "Signalized Crossing": "warningSignalizedCrossing",
        "Uncontrolled Crossing": "warningUncontrolledCrossing", "Curb Transition": "warningCurbTransition",
        "Tactile Guidance": "warningTactileGuidance", "Pedestrian-only Section": "warningPedestrianOnly"
    };
    return t(keys[type] || "warningRamp");
}

function warningVoiceMessage(type) {
    if (type === "Ramp") return t("warningRampVoice");
    if (type === "Pedestrian Crossing") return t("warningCrossingVoice");
    if (type === "Signalized Crossing") return t("warningSignalizedVoice");
    if (type === "Uncontrolled Crossing") return t("warningUncontrolledVoice");
    if (type === "Curb Transition") return t("warningCurbTransitionVoice");
    if (type === "Tactile Guidance") return t("warningTactileVoice");
    if (type === "Pedestrian-only Section") return t("warningPedestrianOnlyVoice");
    if (type.startsWith("Underpass")) return t("warningUnderpassVoice");
    return t("warningCrossingVoice");
}
console.info("[AccessKayseri] script loaded", {
    build: ACCESSKAYSERI_BUILD,
    script: document.currentScript?.src,
    page: window.location.href,
    hospital: locations.hospital
});

// Add starting point marker
const destinationMarkers = {};
const initialStartingPointKey = startingPointSelect.value;
const startMarker = L.marker(locations[initialStartingPointKey]?.coords || map.getCenter())
    .addTo(map)
    .bindPopup(t("startPointMarker", { location: getDestinationLabel(initialStartingPointKey) }));

// Keep a marker for every project location. The selected start marker replaces
// the matching destination marker while that location is the route origin.
Object.keys(locations).forEach(key => {
    destinationMarkers[key] = L.marker(locations[key].coords)
        .addTo(map)
        .bindPopup(getDestinationLabel(key));
    console.debug("[AccessKayseri] destination marker", {
        key,
        name: locations[key].name,
        coordsLatLon: locations[key].coords,
        markerLatLon: [destinationMarkers[key].getLatLng().lat, destinationMarkers[key].getLatLng().lng]
    });
});

// Physical accessibility warnings are kept separate from destination data and
// markers. Coordinates use Leaflet order: [latitude, longitude].
const accessibilityWarnings = [
    {
        id: "warning-1",
        coords: [38.73828, 35.47786],
        type: "Ramp",
        verificationStatus: "reported",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-2",
        coords: [38.73700, 35.47866],
        type: "Ramp",
        verificationStatus: "reported",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-3",
        coords: [38.73548, 35.47927],
        type: "Pedestrian Crossing",
        verificationStatus: "reported",
        voiceMessage: "Dikkat. İleride yaya geçidi bulunmaktadır. Karşıya geçmeden önce yolu kontrol edin."
    },
    {
        id: "warning-4",
        coords: [38.73027, 35.48112],
        type: "Ramp",
        verificationStatus: "reported",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-5",
        coords: [38.73003, 35.48056],
        type: "Ramp",
        verificationStatus: "reported",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-6",
        coords: [38.72879, 35.48464],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-7",
        coords: [38.72822, 35.48502],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-8",
        coords: [38.72762, 35.48532],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-9",
        coords: [38.72702, 35.48565],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-10",
        coords: [38.72550, 35.48640],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-11",
        coords: [38.72471, 35.48682],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-12",
        coords: [38.72317, 35.48719],
        type: "Ramp",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride rampa bulunmaktadır. Yavaşlayın ve geçiş yüzeyine dikkat edin."
    },
    {
        id: "warning-13",
        coords: [38.72287, 35.48720],
        type: "Underpass Entrance",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride alt geçit girişi bulunmaktadır. Geçiş koşulları ve basamaklar doğrulanmamıştır."
    },
    {
        id: "warning-14",
        coords: [38.72165, 35.48739],
        type: "Underpass Exit",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        voiceMessage: "Dikkat. İleride alt geçit çıkışı bulunmaktadır. Geçiş koşulları ve basamaklar doğrulanmamıştır."
    },
    {
        id: "field-crossing-1",
        coords: [38.722548, 35.487314],
        type: "Outside Survey Crossing",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "outside_surveyed_route",
        routeRelevant: false,
        descriptionKey: "warningOutsideCrossingDescription"
    },
    {
        id: "field-crossing-2",
        startCoords: [38.721738, 35.489202],
        endCoords: [38.721789, 35.489264],
        type: "Signalized Crossing",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "on_surveyed_route",
        routeRelevant: true,
        descriptionKey: "warningSignalizedCrossingDescription"
    },
    {
        id: "field-crossing-3",
        startCoords: [38.721899, 35.489469],
        endCoords: [38.721946, 35.489586],
        type: "Signalized Crossing",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "on_surveyed_route",
        routeRelevant: true,
        descriptionKey: "warningSignalizedCrossingDescription"
    },
    {
        id: "field-crossing-4",
        coords: [38.722036, 35.489616],
        type: "Outside Signalized Crossing",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "outside_surveyed_route",
        routeRelevant: false,
        descriptionKey: "warningOutsideSignalDescription"
    },
    {
        id: "field-crossing-5",
        startCoords: [38.722656, 35.491496],
        endCoords: [38.722678, 35.491607],
        type: "Uncontrolled Crossing",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "uncontrolled_crossing",
        routeRelevant: true,
        descriptionKey: "warningUncontrolledCrossingDescription"
    },
    {
        id: "field-curb-1",
        coords: [38.723221, 35.493582],
        type: "Curb Transition",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "reported_curb_transition",
        routeRelevant: true,
        descriptionKey: "warningCurbTransitionDescription"
    },
    {
        id: "field-crossing-7",
        startCoords: [38.723626, 35.494935],
        endCoords: [38.723626, 35.494983],
        type: "Uncontrolled Crossing",
        category: "Pedestrian Crossing",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        surveyClassification: "uncontrolled_crossing",
        routeRelevant: true,
        descriptionKey: "warningUncontrolledNoRampDescription"
    },
    {
        id: "field-tactile-1",
        type: "Tactile Guidance",
        category: "Sidewalk Accessibility",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        associatedWith: "field-crossing-7",
        routeRelevant: true,
        descriptionKey: "warningTactileGuidanceDescription",
        voiceMessageKey: "warningTactileVoice"
    },
    {
        id: "field-pedestrian-only-1",
        type: "Pedestrian-only Section",
        category: "Pedestrian Access",
        verificationStatus: "reported",
        observedOn: "2026-12-04",
        associatedWith: "field-crossing-7",
        routeRelevant: true,
        descriptionKey: "warningPedestrianOnlyDescription",
        voiceMessageKey: "warningPedestrianOnlyVoice"
    }
];

// Route scoring weights. Only measured or explicitly verified categories are
// scored; project-reported warning pins are displayed as reports, not proof of
// accessible infrastructure.
const ACCESSIBILITY_SCORE_WEIGHTS = {
    distance: 0.15,
    rampAccessibility: 0.20,
    stairsObstacles: 0.30,
    pedestrianCrossings: 0.20,
    sidewalkAccessibility: 0.15
};

// Field-survey record shape: { id, category, coords, status: "verified",
// score: 0..100, routeCoverageComplete: true, details }. Serious obstacles
// can be recorded as verified facts even before a full category audit exists.
const verifiedRouteEvidence = [];

const warningMarkerLayer = L.layerGroup().addTo(map);

function createWarningIcon(type) {
    const accessibleType = warningTypeLabel(type);
    let pictogram;
    if (type === "Ramp") {
        pictogram = '<path d="M12 29h18M15 28l10-12h9M22 15h12v13M14 28l4-5" fill="none" stroke="#17212b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><circle cx="18" cy="12" r="3" fill="#17212b"/>';
    } else if (type.startsWith("Underpass")) {
        pictogram = `<path d="M10 29v-8a12 12 0 0 1 24 0v8M14 29h16" fill="none" stroke="#17212b" stroke-width="2.5" stroke-linecap="round"/><path d="${type.endsWith("Entrance") ? "M22 11v11m-4-4 4 4 4-4" : "M22 28V17m-4 4 4-4 4 4"}" fill="none" stroke="#17212b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>`;
    } else if (type === "Signalized Crossing" || type === "Outside Signalized Crossing") {
        pictogram = '<rect x="17" y="5" width="12" height="26" rx="3" fill="#fff" stroke="#17212b" stroke-width="2"/><circle cx="23" cy="11" r="2.5" fill="#b3261e"/><circle cx="23" cy="18" r="2.5" fill="#d58b00"/><circle cx="23" cy="25" r="2.5" fill="#267346"/><path d="M14 34h18" stroke="#17212b" stroke-width="2.5"/>';
    } else if (type === "Uncontrolled Crossing" || type === "Outside Survey Crossing" || type === "Pedestrian Crossing") {
        pictogram = '<path d="M8 11h28M8 17h28M8 23h28M8 29h28" stroke="#17212b" stroke-width="2"/><circle cx="22" cy="7" r="2.3" fill="#17212b"/><path d="m21 11-3 6 5 3 2 7m-7-10-4 6m7-3 5-5 4 2" fill="none" stroke="#17212b" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    } else if (type === "Curb Transition") {
        pictogram = '<path d="M9 28h9l10-12h7M9 33h27" fill="none" stroke="#17212b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/><path d="M12 12h8" stroke="#17212b" stroke-width="2.5" stroke-linecap="round"/>';
    } else if (type === "Tactile Guidance") {
        pictogram = '<path d="M22 8v24" stroke="#17212b" stroke-width="3" stroke-dasharray="3 3"/><g fill="#17212b"><circle cx="14" cy="13" r="1.6"/><circle cx="30" cy="13" r="1.6"/><circle cx="14" cy="21" r="1.6"/><circle cx="30" cy="21" r="1.6"/><circle cx="14" cy="29" r="1.6"/><circle cx="30" cy="29" r="1.6"/></g>';
    } else {
        pictogram = '<circle cx="22" cy="9" r="3" fill="#17212b"/><path d="m21 13-4 9 6 3 2 8m-7-11-5 7m10-6 6-5 4 2" fill="none" stroke="#17212b" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>';
    }
    return L.divIcon({
        className: "accessibility-warning-icon",
        html: `<svg xmlns="http://www.w3.org/2000/svg" width="44" height="52" viewBox="0 0 44 52" role="img" aria-label="${accessibleType}"><path d="M22 2C10.4 2 2 10.6 2 21.6 2 36 22 50 22 50s20-14 20-28.4C42 10.6 33.6 2 22 2Z" fill="#f5c542" stroke="#7a2e00" stroke-width="3"/><circle cx="22" cy="21" r="15" fill="#fff" stroke="#7a2e00" stroke-width="1.5"/>${pictogram}</svg>`,
        iconSize: [44, 52],
        iconAnchor: [22, 50],
        popupAnchor: [0, -48]
    });
}

function renderAccessibilityWarnings() {
    warningMarkerLayer.clearLayers();
    accessibilityWarnings.forEach(warning => {
        const points = warningCoordinates(warning);
        if (!points.length) return;
        const popup = warningPopupContent(warning);
        if (points.length === 2) {
            L.polyline(points, {
                color: warning.type === "Signalized Crossing" ? "#165b9b" : "#9a3b00",
                weight: 5,
                dashArray: warning.type === "Uncontrolled Crossing" ? "7 6" : null
            }).bindPopup(popup).addTo(warningMarkerLayer);
        }
        points.forEach((coords, endpointIndex) => {
            const marker = L.marker(coords, {
                icon: createWarningIcon(warning.type),
                title: warningTypeLabel(warning.type)
            }).bindPopup(popup);
            marker.addTo(warningMarkerLayer);
            console.debug("[AccessKayseri] accessibility warning marker", {
                id: warning.id,
                type: warning.type,
                endpointIndex: points.length === 2 ? endpointIndex : null,
                coordsLatLon: [...coords],
                markerLatLon: [marker.getLatLng().lat, marker.getLatLng().lng],
                verificationStatus: warning.verificationStatus || "reported"
            });
        });
    });
}

function warningCoordinates(warning) {
    if (Array.isArray(warning.coords)) return [warning.coords];
    if (Array.isArray(warning.startCoords) && Array.isArray(warning.endCoords)) {
        return [warning.startCoords, warning.endCoords];
    }
    return [];
}

function warningPopupContent(warning) {
    const coords = warningCoordinates(warning);
    const coordinateText = coords.length === 2
        ? `${t("segmentStart")}: ${coords[0][0]}, ${coords[0][1]}<br>${t("segmentEnd")}: ${coords[1][0]}, ${coords[1][1]}`
        : coords.length === 1 ? `${t("latitude")}: ${coords[0][0]}<br>${t("longitude")}: ${coords[0][1]}` : t("noExactCoordinates");
    const related = accessibilityWarnings.filter(item => item.associatedWith === warning.id)
        .map(item => `<li><strong>${escapeHtml(warningTypeLabel(item.type))}:</strong> ${escapeHtml(t(item.descriptionKey))}</li>`).join("");
    const description = warning.descriptionKey ? `<p>${escapeHtml(t(warning.descriptionKey))}</p>` : "";
    const classification = warning.surveyClassification
        ? `<br>${t("surveyClassificationLabel")}: ${t(`surveyClass_${warning.surveyClassification}`)}` : "";
    return `<strong>${escapeHtml(warningTypeLabel(warning.type))}</strong>${description}${related ? `<ul>${related}</ul>` : ""}<br>${coordinateText}${warning.observedOn ? `<br>${t("observed")}: ${warning.observedOn}` : ""}${classification}<br>${t("warningObservedReported")}`;
}

renderAccessibilityWarnings();

// Route generation
let currentRoute = null;
let currentLocationMarker = null;
let userCoords = null;
let locationWatchId = null;
let routeSteps = [];
let routeStepIsStraight = [];
let routeWalkSecondsPerMeter = null;
let routeStepPoints = [];
let routeLine = [];
let routeCumulativeMeters = [];
let routeStepProgressMeters = [];
let routeLineIndex = 0;
let routeWarningPins = [];
const announcedAccessibilityWarningIds = new Set();
let currentStepIndex = 0;
let navigationActive = false;
let activeDestination = null;
let routeStartKey = null;
let routeStartCoords = null;
let routeMarkerStartKey = null;
let calculatedStartKey = null;
let routeRequestId = 0;
let calculatedDestinationKey = null;
let lastReliableGpsFix = null;
let lastMovementFix = null;
let walkHeading = null;
let offRouteReadings = 0;
let recalculatingRoute = false;
let lastRecalculationAt = 0;
let lastTurnHintStep = -1;
let lastCorrectionAt = 0;
let wakeLock = null;
const MAX_GUIDANCE_GPS_ACCURACY_METERS = 50;
let weakGpsSince = 0;
let lastWeakGpsWarningAt = 0;
const OFF_ROUTE_DISTANCE_METERS = 50;
const OFF_ROUTE_READINGS_REQUIRED = 3;
const OFF_ROUTE_RECALCULATION_COOLDOWN_MS = 15000;

const instructionElement = document.getElementById("instruction");
const progressElement = document.getElementById("progress");
const statusElement = document.getElementById("status");
const startButton = document.getElementById("startButton");
const nextButton = document.getElementById("nextButton");
const repeatButton = document.getElementById("repeatButton");
const stopButton = document.getElementById("stopButton");
const locationButton = document.getElementById("locationButton");
const voiceAssistantButton = document.getElementById("voiceAssistantButton");
const voiceAssistantHelp = document.getElementById("voiceAssistantHelp");
const accessibleRouteComparison = document.getElementById("accessibleRouteComparison");
const accessibleRouteSummary = document.getElementById("accessibleRouteSummary");
const accessibleRouteResults = document.getElementById("accessibleRouteResults");
const languageSelect = document.getElementById("languageSelect");
const languageSelectLabel = document.getElementById("languageSelectLabel");
const voiceTutorialExamples = document.getElementById("voiceTutorialExamples");
const playTutorialButton = document.getElementById("playTutorialButton");
const destinationSelect = document.getElementById("destination");
let lastSpokenText = "";
let assistantPendingSelection = null;
let confirmedDestinationKey = null;
let confirmedStartKey = null;
let voiceRecognition = null;
let voiceListening = false;
let voiceStarting = false;
let tapToTalkEnabled = true;       // tap anywhere on the screen to talk (made for blind users)
try { tapToTalkEnabled = localStorage.getItem("accessKayseriTapToTalk") !== "false"; } catch (_) { /* Optional preference. */ }
let autoListenCount = 0;           // automatic listens since the last tap (stops endless loops)
let lastScreenActivationAt = 0;
let lastPointerDownAt = 0;
let recognitionTranscript = "";
let recognitionError = "";
let availableRouteOptions = [];
let selectedRouteIndex = null;
let languageSwitchStoppingRecognition = false;
let speechSequenceId = 0;
let selectedSpeechVoice = null;
const voiceIntroSeenThisSession = new Set();

function tutorialSpeechText() {
    const examples = t("tutorialCommands").join(" ");
    return `${t("tutorialSpeech")} ${examples}`;
}

function getStartingPointLabel(key = startingPointSelect.value) {
    return key === "currentLocation" ? t("currentLocationOption") : getDestinationLabel(key);
}

function syncLocationChoiceOptions() {
    const startKey = startingPointSelect.value;
    const destinationKey = destinationSelect.value;
    [...startingPointSelect.options].forEach(option => {
        option.disabled = Boolean(option.value && option.value !== "currentLocation" && option.value === destinationKey);
    });
    [...destinationSelect.options].forEach(option => {
        option.disabled = Boolean(option.value && option.value === startKey);
    });
}

function syncStartingPointMarker(coords = null, markerKey = routeMarkerStartKey || startingPointSelect.value) {
    const startKey = markerKey;
    const markerCoords = coords || (startKey === "currentLocation"
        ? routeStartCoords || userCoords
        : locations[startKey]?.coords);
    if (markerCoords) {
        startMarker.setLatLng(markerCoords);
        if (!map.hasLayer(startMarker)) startMarker.addTo(map);
    } else if (map.hasLayer(startMarker)) {
        map.removeLayer(startMarker);
    }
    startMarker.setPopupContent(t("startPointMarker", { location: getStartingPointLabel(startKey) }));
    Object.keys(destinationMarkers).forEach(key => {
        if (key === startKey) {
            if (map.hasLayer(destinationMarkers[key])) map.removeLayer(destinationMarkers[key]);
        } else if (!map.hasLayer(destinationMarkers[key])) {
            destinationMarkers[key].addTo(map);
        }
    });
}

function applyLanguage(language) {
    selectedLanguage = language === "tr" ? "tr" : "en";
    document.documentElement.lang = selectedLanguage === "tr" ? "tr" : "en";
    document.title = t("pageTitle");
    languageSelect.value = selectedLanguage;
    languageSelectLabel.textContent = t("languageLabel");
    document.querySelectorAll("[data-i18n]").forEach(element => {
        const key = element.dataset.i18n;
        const value = t(key);
        if (typeof value === "string") element.textContent = value;
    });
    document.querySelectorAll("[data-i18n-aria]").forEach(element => {
        element.setAttribute("aria-label", t(element.dataset.i18nAria));
    });
    document.querySelectorAll("option[data-destination]").forEach(option => {
        option.textContent = getDestinationLabel(option.dataset.destination);
    });
    voiceAssistantButton.setAttribute("aria-label", voiceListening ? t("voiceButtonStopLabel") : t("voiceButtonLabel"));
    voiceAssistantButton.setAttribute("aria-describedby", "voiceAssistantHelp");
    voiceAssistantButton.setAttribute("aria-pressed", String(voiceListening));
    voiceAssistantButton.querySelector("[data-i18n='voiceAssistantButton']").textContent = t("voiceAssistantButton");
    voiceAssistantHelp.textContent = voiceListening
        ? t("voiceAssistantListeningHelp")
        : t("voiceAssistantHelp");
    voiceTutorialExamples.replaceChildren(...t("tutorialCommands").map(command => {
        const item = document.createElement("li");
        item.textContent = command;
        return item;
    }));
    document.querySelectorAll(".leaflet-control-zoom-in").forEach(control => {
        control.title = selectedLanguage === "tr" ? "Yakınlaştır" : "Zoom in";
        control.setAttribute("aria-label", control.title);
    });
    document.querySelectorAll(".leaflet-control-zoom-out").forEach(control => {
        control.title = selectedLanguage === "tr" ? "Uzaklaştır" : "Zoom out";
        control.setAttribute("aria-label", control.title);
    });
    syncLocationChoiceOptions();
    syncStartingPointMarker(routeStartCoords, routeMarkerStartKey || startingPointSelect.value);
    Object.keys(destinationMarkers).forEach(key => destinationMarkers[key].setPopupContent(getDestinationLabel(key)));
    accessibilityWarnings.forEach(warning => { warning.voiceMessage = warningVoiceMessage(warning.type); });
    renderAccessibilityWarnings();
    refreshAutomaticSpeechVoice();
    if (voiceRecognition && !voiceListening) voiceRecognition.lang = selectedLanguage === "tr" ? "tr-TR" : "en-US";
    try { localStorage.setItem("accessKayseriLanguage", selectedLanguage); } catch (_) { /* Optional preference. */ }
    statusElement.textContent = t("routeDefaultStatus");
    if (availableRouteOptions.length && selectedRouteIndex !== null) {
        selectRouteAlternative(selectedRouteIndex, false, true);
    }
}

function setSpeechLiveAnnouncementsMuted(muted) {
    [statusElement, instructionElement, voiceAssistantHelp, accessibleRouteSummary].forEach(element => {
        if (!element) return;
        if (!element.dataset.originalLive) element.dataset.originalLive = element.getAttribute("aria-live") || "polite";
        element.setAttribute("aria-live", muted ? "off" : element.dataset.originalLive);
    });
}

function voiceLanguageMatches(voice, language = selectedLanguage) {
    const tag = (voice.lang || "").toLowerCase();
    return language === "tr" ? tag === "tr" || tag.startsWith("tr-") : /^en-(us|gb)(-|$)/.test(tag) || /^en-[a-z]{2,3}$/.test(tag);
}

function getCompatibleSpeechVoices(language = selectedLanguage) {
    const voices = window.speechSynthesis?.getVoices?.() || [];
    return voices.filter(voice => voiceLanguageMatches(voice, language)).sort((a, b) => {
        const rank = voice => {
            const tag = (voice.lang || "").toLowerCase();
            const locale = language === "tr"
                ? (tag === "tr-tr" ? 0 : 1)
                : (tag.startsWith("en-us") ? 0 : tag.startsWith("en-gb") ? 1 : 2);
            // Browser/OS default is the device's own recommendation, but only
            // among voices that already match the requested language.
            return [locale, voice.default ? 0 : 1, voice.localService ? 0 : 1];
        };
        const rankA = rank(a);
        const rankB = rank(b);
        return rankA[0] - rankB[0] || rankA[1] - rankB[1] || rankA[2] - rankB[2];
    });
}

function speechVoiceAvailabilityMessage() {
    if (!("speechSynthesis" in window)) return t("speechVoiceUnavailable");
    return window.speechSynthesis.getVoices().length ? t("speechVoiceUnavailable") : t("speechVoiceLoading");
}

function findSynthesisVoice() {
    if (selectedSpeechVoice && voiceLanguageMatches(selectedSpeechVoice, selectedLanguage)) return selectedSpeechVoice;
    const matching = getCompatibleSpeechVoices()[0];
    if (matching) return matching;
    // No voice matches the page language: use the phone's default voice (or any voice) rather than
    // staying silent. A voice with the wrong accent is much better than no voice at all.
    const everyVoice = window.speechSynthesis?.getVoices?.() || [];
    return everyVoice.find(voice => voice.default) || everyVoice[0] || null;
}

function refreshAutomaticSpeechVoice() {
    const deviceVoices = window.speechSynthesis?.getVoices?.() || [];
    const voices = getCompatibleSpeechVoices();
    console.info("[AccessKayseri] browser speech voices", deviceVoices.map(voice => ({
        name: voice.name, lang: voice.lang, voiceURI: voice.voiceURI, default: voice.default
    })));
    selectedSpeechVoice = voices[0] || null;
    if (selectedSpeechVoice) {
        console.info("[AccessKayseri] automatically selected matching speech voice", {
            applicationLanguage: selectedLanguage,
            name: selectedSpeechVoice.name,
            lang: selectedSpeechVoice.lang,
            voiceURI: selectedSpeechVoice.voiceURI
        });
    } else {
        console.warn("[AccessKayseri] no speech voice matches the selected language", {
            applicationLanguage: selectedLanguage,
            expected: selectedLanguage === "tr" ? "tr-TR" : "en-US"
        });
    }
}

if ("speechSynthesis" in window) {
    if (typeof window.speechSynthesis.addEventListener === "function") {
        window.speechSynthesis.addEventListener("voiceschanged", refreshAutomaticSpeechVoice);
    } else {
        window.speechSynthesis.onvoiceschanged = refreshAutomaticSpeechVoice;
    }
}

function clearRoutePreview() {
    if (currentRoute) map.removeLayer(currentRoute);
    currentRoute = null;
    routeSteps = [];
    routeStepIsStraight = [];
    routeStepPoints = [];
    routeLine = [];
    routeCumulativeMeters = [];
    routeStepProgressMeters = [];
    routeLineIndex = 0;
    routeWarningPins = [];
    currentStepIndex = 0;
    calculatedDestinationKey = null;
    calculatedStartKey = null;
    routeStartKey = null;
    routeStartCoords = null;
    routeMarkerStartKey = null;
    availableRouteOptions = [];
    selectedRouteIndex = null;
    accessibleRouteComparison.hidden = true;
    accessibleRouteSummary.textContent = "";
    accessibleRouteResults.replaceChildren();
}

destinationSelect.addEventListener("change", async event => {
    const key = event.currentTarget.value;
    routeRequestId += 1;
    clearRoutePreview();
    confirmedDestinationKey = null;
    if (navigationActive) {
        stopLiveLocation();
        setNavigationActive(false);
    }
    if (startingPointSelect.value === "currentLocation") syncStartingPointMarker();
    activeDestination = locations[key] || null;
    assistantPendingSelection = null;
    syncLocationChoiceOptions();
    console.info("[AccessKayseri] destination selected", {
        build: ACCESSKAYSERI_BUILD,
        selectedValue: key,
        location: locations[key] || null
    });
    if (!key) {
        statusElement.textContent = t("routeDefaultStatus");
        return;
    }
    statusElement.textContent = t("destinationSelected", { destination: getDestinationLabel(key) });
    if (startingPointSelect.value === "currentLocation") {
        await planAndAnnounceFromCurrentLocation(key, { startNavigationAfter: false });
    }
});

startingPointSelect.addEventListener("change", event => {
    const key = event.currentTarget.value;
    routeRequestId += 1;
    clearRoutePreview();
    confirmedStartKey = null;
    assistantPendingSelection = null;
    if (navigationActive) {
        stopLiveLocation();
        setNavigationActive(false);
    }
    routeStartKey = key;
    syncLocationChoiceOptions();
    syncStartingPointMarker(routeStartCoords, routeMarkerStartKey || startingPointSelect.value);
    statusElement.textContent = key
        ? t("startPointSelected", { location: getStartingPointLabel(key) })
        : t("chooseStartingPointError");
});

let lastLocationAccuracy = null; // metres: how precise the last fix from getCurrentLocation was

// Finds where the user is. Phones indoors and laptops often give a rough first position, so this
// waits for a good one, then accepts a rougher one (with a warning) instead of giving up.
function getCurrentLocation() {
    return new Promise((resolve, reject) => {
        if (!window.isSecureContext) {
            reject(new Error(t("locationSecureError")));
            return;
        }
        if (!navigator.geolocation) {
            reject(new Error(t("locationUnsupported")));
            return;
        }

        const GOOD_ACCURACY_METERS = 50;      // precise enough: use it at once
        const USABLE_ACCURACY_METERS = 500;   // rough: use it after waiting, with a warning
        const PROGRESS_MS = 6000;             // say "still looking" if it takes this long
        const PATIENCE_MS = 14000;            // after this, accept a rough position
        const GIVE_UP_MS = 32000;

        let best = null;
        let finished = false;
        let patienceOver = false;
        let fallbackStarted = false;
        let lastError = null;
        let watchId = null;
        const timers = [];

        const finish = () => {
            finished = true;
            timers.forEach(clearTimeout);
            if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        };
        const succeed = position => {
            if (finished) return;
            finish();
            lastLocationAccuracy = Number(position.coords.accuracy);
            resolve([position.coords.latitude, position.coords.longitude]);
        };
        const failWith = error => {
            if (finished) return;
            finish();
            if (best && Number(best.coords.accuracy) > USABLE_ACCURACY_METERS) {
                reject(new Error(t("locationTooImprecise", { meters: Math.round(best.coords.accuracy) })));
            } else if (error && error.code === 1) {
                reject(new Error(t("locationDenied")));
            } else if (error && error.code === 3) {
                reject(new Error(t("locationTimeout")));
            } else if (error && error.code === 2) {
                reject(new Error(t("locationUnavailableHint")));
            } else {
                reject(new Error(t("locationGenericError")));
            }
        };
        const consider = position => {
            if (finished) return;
            const accuracy = Number(position.coords.accuracy);
            if (!Number.isFinite(accuracy)) return;
            if (!best || accuracy < best.coords.accuracy) best = position;
            if (accuracy <= GOOD_ACCURACY_METERS || (patienceOver && accuracy <= USABLE_ACCURACY_METERS)) succeed(position);
        };
        const onError = error => {
            lastError = error;
            console.warn("[AccessKayseri] location lookup error", { code: error.code, message: error.message });
            if (error.code === error.PERMISSION_DENIED) failWith(error); // nothing can fix this except the user
        };

        watchId = navigator.geolocation.watchPosition(consider, onError,
            { enableHighAccuracy: true, maximumAge: 0, timeout: GIVE_UP_MS });

        timers.push(setTimeout(() => {
            if (!finished) speakInstruction(t("locationStillSearching"));
        }, PROGRESS_MS));
        timers.push(setTimeout(() => {
            if (finished) return;
            patienceOver = true;
            if (best && Number(best.coords.accuracy) <= USABLE_ACCURACY_METERS) {
                succeed(best);
                return;
            }
            if (fallbackStarted) return;
            fallbackStarted = true;
            // Last resort: a network-based position (Wi-Fi or mobile towers). It often works indoors.
            navigator.geolocation.getCurrentPosition(consider, onError,
                { enableHighAccuracy: false, maximumAge: 120000, timeout: 15000 });
        }, PATIENCE_MS));
        timers.push(setTimeout(() => {
            if (finished) return;
            if (best && Number(best.coords.accuracy) <= USABLE_ACCURACY_METERS) succeed(best);
            else failWith(lastError);
        }, GIVE_UP_MS));
    });
}

function displayCurrentLocation(coords, fix = null) {
    userCoords = coords;
    if (currentLocationMarker) map.removeLayer(currentLocationMarker);
    currentLocationMarker = L.marker(coords).addTo(map).bindPopup(t("currentLocationPopup")).openPopup();
    map.setView(coords, 16);
    if (navigationActive && fix) processNavigationFix(coords, fix);
}

// Asks OpenStreetMap's Nominatim service which street the coordinates are on. Returns null if it
// cannot be reached within 4 seconds, so the app never waits long for it.
async function reverseGeocodePlace(coords) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 4000);
    try {
        const url = "https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&addressdetails=1" +
            `&lat=${coords[0]}&lon=${coords[1]}&accept-language=${selectedLanguage === "tr" ? "tr" : "en"}`;
        const response = await fetch(url, { signal: controller.signal, headers: { Accept: "application/json" } });
        if (!response.ok) throw new Error("HTTP " + response.status);
        const data = await response.json();
        const a = data.address || {};
        return {
            road: a.road || a.pedestrian || a.footway || a.path || a.cycleway || "",
            area: a.neighbourhood || a.suburb || a.quarter || a.city_district || a.village || "",
            name: data.name || a.amenity || a.building || ""
        };
    } catch (error) {
        console.warn("[AccessKayseri] street name lookup failed", error);
        return null;
    } finally {
        window.clearTimeout(timer);
    }
}

// Distances written out in words so the voice reads them clearly ("340 meters", not "340 m").
function spokenDistance(meters) {
    const turkish = selectedLanguage === "tr";
    if (meters >= 1000) {
        const km = (meters / 1000).toLocaleString(turkish ? "tr-TR" : "en-US", { maximumFractionDigits: 1 });
        return turkish ? `${km} kilometre` : `${km} kilometers`;
    }
    const rounded = Math.max(10, Math.round(meters / 10) * 10);
    return turkish ? `${rounded} metre` : `${rounded} meters`;
}

// A spoken description of where the user is. brief = just the street; full adds the nearest known
// place and how accurate the position is.
async function describeMyLocation(coords, brief = false) {
    const parts = [];
    const place = await reverseGeocodePlace(coords);
    if (place && place.road) {
        parts.push(t("youAreOn", { place: [place.road, place.area].filter(Boolean).join(", ") }));
    } else if (place && (place.name || place.area)) {
        parts.push(t("youAreNear", { place: place.name || place.area }));
    } else if (!brief) {
        parts.push(t("locationNoName"));
    }
    if (!brief) {
        let nearest = null;
        for (const [key, location] of Object.entries(locations)) {
            const distance = distanceInMeters(coords, location.coords);
            if (!nearest || distance < nearest.distance) nearest = { key, distance };
        }
        if (nearest && nearest.distance < 5000) {
            parts.push(t("nearestKnown", { name: getDestinationLabel(nearest.key), distance: spokenDistance(nearest.distance) }));
        }
        if (Number.isFinite(lastLocationAccuracy) && lastLocationAccuracy > 50) {
            parts.push(t("locationAccuracyNote", { meters: Math.round(lastLocationAccuracy) }));
        }
    }
    return parts.join(" ");
}

function distanceInMeters(a, b) {
    const toRadians = value => value * Math.PI / 180;
    const lat1 = toRadians(a[0]);
    const lat2 = toRadians(b[0]);
    const dLat = lat2 - lat1;
    const dLon = toRadians(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 +
        Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
    return 6371000 * 2 * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

function pointToSegmentDistanceMeters(point, start, end) {
    const meanLatitude = (point[0] + start[0] + end[0]) / 3 * Math.PI / 180;
    const metersPerLongitudeDegree = 111320 * Math.cos(meanLatitude);
    const toXY = coords => [coords[1] * metersPerLongitudeDegree, coords[0] * 110540];
    const p = toXY(point);
    const a = toXY(start);
    const b = toXY(end);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared === 0
        ? 0
        : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
    return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

// Navigation-only route projection helpers. Accessibility scoring continues to
// use pointToSegmentDistanceMeters unchanged.
function distanceToSegment(point, start, end) {
    const meanLatitude = (point[0] + start[0] + end[0]) / 3 * Math.PI / 180;
    const metersPerLongitudeDegree = 111320 * Math.cos(meanLatitude);
    const toXY = coords => [coords[1] * metersPerLongitudeDegree, coords[0] * 110540];
    const p = toXY(point);
    const a = toXY(start);
    const b = toXY(end);
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const lengthSquared = dx * dx + dy * dy;
    const fraction = lengthSquared === 0 ? 0 : Math.max(0, Math.min(1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / lengthSquared));
    return { distance: Math.hypot(p[0] - (a[0] + fraction * dx), p[1] - (a[1] + fraction * dy)), fraction };
}

function bearingDegrees(start, end) {
    const toRadians = value => value * Math.PI / 180;
    const toDegrees = value => value * 180 / Math.PI;
    const lat1 = toRadians(start[0]);
    const lat2 = toRadians(end[0]);
    const deltaLon = toRadians(end[1] - start[1]);
    const y = Math.sin(deltaLon) * Math.cos(lat2);
    const x = Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(deltaLon);
    return (toDegrees(Math.atan2(y, x)) + 360) % 360;
}

function pointAlongRoute(distanceMeters) {
    if (!routeLine.length) return null;
    if (distanceMeters <= 0) return routeLine[0];
    for (let index = 1; index < routeLine.length; index += 1) {
        if (routeCumulativeMeters[index] < distanceMeters) continue;
        const segmentLength = routeCumulativeMeters[index] - routeCumulativeMeters[index - 1];
        const fraction = segmentLength ? (distanceMeters - routeCumulativeMeters[index - 1]) / segmentLength : 0;
        return [
            routeLine[index - 1][0] + (routeLine[index][0] - routeLine[index - 1][0]) * fraction,
            routeLine[index - 1][1] + (routeLine[index][1] - routeLine[index - 1][1]) * fraction
        ];
    }
    return routeLine.at(-1);
}

function projectOntoRoute(coords, searchFrom = 0, fullSearch = false) {
    if (routeLine.length < 2) return null;
    let nearest = { distance: Infinity, progress: 0, index: 0 };
    const first = fullSearch ? 0 : Math.max(0, searchFrom - 80);
    const last = fullSearch ? routeLine.length - 2 : Math.min(routeLine.length - 2, searchFrom + 160);
    for (let index = first; index <= last; index += 1) {
        const projection = distanceToSegment(coords, routeLine[index], routeLine[index + 1]);
        if (projection.distance >= nearest.distance) continue;
        const segmentLength = routeCumulativeMeters[index + 1] - routeCumulativeMeters[index];
        nearest = { distance: projection.distance, progress: routeCumulativeMeters[index] + segmentLength * projection.fraction, index };
    }
    return nearest;
}

function warningAnchor(warning) {
    const points = warningCoordinates(warning);
    if (points.length === 2) return [(points[0][0] + points[1][0]) / 2, (points[0][1] + points[1][1]) / 2];
    return points[0] || null;
}

function distanceFromWarningToRouteMeters(warningOrCoords, routeCoordinates) {
    const observationPoints = Array.isArray(warningOrCoords) ? [warningOrCoords] : warningCoordinates(warningOrCoords);
    if (!observationPoints.length) return Infinity;
    let nearest = Infinity;
    for (let index = 1; index < routeCoordinates.length; index += 1) {
        const start = [routeCoordinates[index - 1][1], routeCoordinates[index - 1][0]];
        const end = [routeCoordinates[index][1], routeCoordinates[index][0]];
        for (const point of observationPoints) nearest = Math.min(nearest, pointToSegmentDistanceMeters(point, start, end));
        if (observationPoints.length === 2) {
            nearest = Math.min(nearest,
                pointToSegmentDistanceMeters(start, observationPoints[0], observationPoints[1]),
                pointToSegmentDistanceMeters(end, observationPoints[0], observationPoints[1]));
        }
    }
    return nearest;
}

function verifiedFactScore(fact) {
    if (fact.category === "stairsObstacles" && fact.hasObstacle === true) {
        if (String(fact.type).toLowerCase() === "stairs" || String(fact.severity).toLowerCase() === "serious") return 0;
        return Math.max(0, Math.min(fact.score, 25));
    }
    return Math.max(0, Math.min(fact.score, 100));
}

function assessRouteAlternatives(alternatives) {
    const distances = alternatives.map(item => item.route.distance);
    const shortestDistance = Math.min(...distances);
    const longestDistance = Math.max(...distances);
    return alternatives.map(item => {
        const routeWarnings = accessibilityWarnings.filter(warning =>
            warning.routeRelevant !== false && warningCoordinates(warning).length > 0 &&
            distanceFromWarningToRouteMeters(warning, item.route.geometry.coordinates) <= 25
        );
        // Warning IDs are unique; a pin is counted once even when multiple
        // adjacent route segments pass within the matching radius.
        const uniqueWarnings = [...new Map(routeWarnings.map(warning => [warning.id, warning])).values()];
        const verifiedFacts = verifiedRouteEvidence.filter(fact =>
            fact.status === "verified" && fact.coords && Number.isFinite(fact.score) &&
            distanceFromWarningToRouteMeters(fact.coords, item.route.geometry.coordinates) <= 25
        );
        const verifiedObstacleFacts = verifiedFacts.filter(fact =>
            fact.category === "stairsObstacles" && fact.hasObstacle === true
        );
        const obstacleAuditComplete = verifiedFacts.some(fact =>
            fact.category === "stairsObstacles" && fact.routeCoverageComplete === true
        );
        const completeCategoryScores = {};
        for (const [category, weight] of Object.entries(ACCESSIBILITY_SCORE_WEIGHTS)) {
            if (category === "distance") continue;
            const coverage = verifiedFacts.filter(fact => fact.category === category && fact.routeCoverageComplete === true);
            if (coverage.length) {
                // The worst verified condition on the route controls the
                // category score; duplicate IDs are collapsed first.
                const uniqueFacts = [...new Map(coverage.map(fact => [fact.id, fact])).values()];
                completeCategoryScores[category] = {
                    score: Math.min(...uniqueFacts.map(verifiedFactScore)),
                    weight,
                    complete: true,
                    facts: uniqueFacts
                };
            }
        }
        if (!completeCategoryScores.stairsObstacles && verifiedObstacleFacts.length) {
            const uniqueObstacles = [...new Map(verifiedObstacleFacts.map(fact => [fact.id, fact])).values()];
            completeCategoryScores.stairsObstacles = {
                score: Math.min(...uniqueObstacles.map(verifiedFactScore)),
                weight: ACCESSIBILITY_SCORE_WEIGHTS.stairsObstacles,
                complete: false,
                facts: uniqueObstacles
            };
        }
        const distanceScore = longestDistance === shortestDistance
            ? 100
            : 100 * (longestDistance - item.route.distance) / (longestDistance - shortestDistance);
        const scoredCategories = {
            distance: { score: distanceScore, weight: ACCESSIBILITY_SCORE_WEIGHTS.distance, complete: true },
            ...completeCategoryScores
        };
        const scoreWeight = Object.values(scoredCategories).reduce((sum, category) => sum + category.weight, 0);
        const coveredWeight = Object.values(scoredCategories).reduce(
            (sum, category) => sum + (category.complete ? category.weight : 0), 0
        );
        const weightedScore = Object.values(scoredCategories).reduce(
            (sum, category) => sum + category.score * category.weight, 0
        ) / scoreWeight;
        const dataCoveragePercent = Math.round(coveredWeight * 100);
        const missingCategories = Object.keys(ACCESSIBILITY_SCORE_WEIGHTS)
            .filter(category => !scoredCategories[category]);
        const incompleteCategories = Object.keys(scoredCategories)
            .filter(category => !scoredCategories[category].complete && category !== "distance");
        return {
            ...item,
            score: Math.round(weightedScore),
            dataCoveragePercent,
            scoredCategories,
            missingCategories,
            incompleteCategories,
            warnings: uniqueWarnings,
            verifiedFacts,
            verifiedObstacleFacts,
            obstacleAuditComplete,
            recommendationReliable: Math.abs(coveredWeight - 1) < 0.000001
        };
    });
}

function formatRouteDistance(meters) {
    const locale = selectedLanguage === "tr" ? "tr-TR" : "en-US";
    return meters >= 1000
        ? `${(meters / 1000).toLocaleString(locale, { maximumFractionDigits: 1 })} ${t("distanceUnitKm")}`
        : `${Math.round(meters).toLocaleString(locale)} ${t("distanceUnitM")}`;
}

function formatRouteDuration(seconds) {
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} ${t("minuteUnit")}`;
    return `${Math.floor(minutes / 60)} ${t("hourUnit")} ${minutes % 60} ${t("minuteUnit")}`;
}

function formatSpokenRouteDuration(seconds) {
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `${minutes} ${t("spokenMinuteUnit")}`;
    const hours = Math.floor(minutes / 60);
    const remainingMinutes = minutes % 60;
    return remainingMinutes
        ? `${hours} ${t("spokenHourUnit")} ${remainingMinutes} ${t("spokenMinuteUnit")}`
        : `${hours} ${t("spokenHourUnit")}`;
}

function getLocalizedRouteInstruction(step, destinationKey) {
    const maneuver = step.maneuver || {};
    const type = maneuver.type || "continue";
    const modifier = maneuver.modifier || "straight";
    const instructionKeys = {
        "turn:left": "turnLeft", "turn:right": "turnRight", "turn:straight": "straight",
        "turn:slight left": "slightLeft", "turn:slight right": "slightRight",
        "turn:sharp left": "sharpLeft", "turn:sharp right": "sharpRight",
        "turn:uturn": "uturn", "continue:straight": "straight", "new name:straight": "straight",
        "roundabout:undefined": "roundabout", "rotary:undefined": "roundabout"
    };
    if (type === "arrive") return t("arrival", { destination: getDestinationLabel(destinationKey) });
    const streetName = step.name || step.ref || "";
    if (type === "depart") return t("depart", { street: streetName ? t("along", { street: streetName }) : "" });
    const specialTypes = {
        merge: "merge", fork: modifier === "left" ? "forkLeft" : modifier === "right" ? "forkRight" : "forkStraight",
        "end of road": instructionKeys[`turn:${modifier}`] || "endOfRoad", "on ramp": "onRamp",
        "off ramp": "offRamp", "exit roundabout": "exitRoundabout"
    };
    const key = instructionKeys[`${type}:${modifier}`] || specialTypes[type] ||
        (type === "roundabout" || type === "rotary" || type === "roundabout turn" ? "roundabout" : "straight");
    const action = t(key);
    if (key === "roundabout") return action;
    if (streetName && type === "merge") return t("mergeOntoStreet", { street: streetName });
    if (streetName && type === "on ramp") return t("onRampStreet", { street: streetName });
    if (streetName && type === "off ramp") return t("offRampStreet", { street: streetName });
    if (streetName && key === "straight") return t("continueOnStreet", { street: streetName });
    if (streetName) return t("turnOntoStreet", { action: action.toLocaleLowerCase(selectedLanguage === "tr" ? "tr-TR" : "en-US"), direction: action, street: streetName });
    const locale = selectedLanguage === "tr" ? "tr-TR" : "en-US";
    return `${action.charAt(0).toLocaleUpperCase(locale)}${action.slice(1)}.`;
}

function categoryLabel(category) {
    const labels = {
        rampAccessibility: "rampAccessibilityLabel", stairsObstacles: "stairsObstaclesLabel",
        pedestrianCrossings: "crossingAccessibilityLabel", sidewalkAccessibility: "sidewalkAccessibilityLabel"
    };
    return t(labels[category] || "missingInfo");
}

function escapeHtml(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[character]);
}

function renderRouteComparison() {
    if (!availableRouteOptions.length) {
        accessibleRouteComparison.hidden = true;
        return;
    }
    accessibleRouteComparison.hidden = false;
    const allRoutesReliable = availableRouteOptions.every(option => option.recommendationReliable);
    const highestOption = availableRouteOptions.reduce((best, option) =>
        option.score > best.score ? option : best, availableRouteOptions[0]);
    accessibleRouteSummary.textContent = allRoutesReliable
        ? t("reliableRouteRecommendation", { route: highestOption.index + 1 })
        : t("insufficientAccessibilityData");

    accessibleRouteResults.innerHTML = availableRouteOptions.map(option => {
        const routeNumber = option.index + 1;
        const ramps = option.warnings.filter(warning => warning.type === "Ramp").length;
        const crossings = option.warnings.filter(warning => warning.category === "Pedestrian Crossing" || warning.type === "Pedestrian Crossing").length;
        const underpasses = option.warnings.filter(warning => warning.type.startsWith("Underpass")).length;
        const verifiedRamps = option.verifiedFacts.filter(fact => fact.category === "rampAccessibility").length;
        const verifiedCrossings = option.verifiedFacts.filter(fact => fact.category === "pedestrianCrossings").length;
        const verifiedSidewalks = option.verifiedFacts.filter(fact => fact.category === "sidewalkAccessibility").length;
        const verifiedObstacles = option.verifiedObstacleFacts.length;
        const unknownCategories = [...new Set([...option.missingCategories, ...option.incompleteCategories])];
        const unknownList = unknownCategories.length
            ? unknownCategories.map(categoryLabel).join(", ")
            : t("noMissingInfo");
        const recommended = allRoutesReliable && option.index === highestOption.index;
        const obstacleStatus = verifiedObstacles
            ? t("obstaclePenalty")
            : t(option.obstacleAuditComplete ? "noObstacleFound" : "noVerifiedObstacleAudit");
        const warningDetails = option.warnings.map(warning => {
            const date = warning.observedOn ? `; ${t("observed")}: ${warning.observedOn}` : "";
            const coordinates = warningCoordinates(warning).length === 2
                ? `${t("segmentStart")}: ${warning.startCoords.join(", ")}; ${t("segmentEnd")}: ${warning.endCoords.join(", ")}`
                : `${t("latitude")}: ${warning.coords[0]}, ${t("longitude")}: ${warning.coords[1]}`;
            const related = accessibilityWarnings.filter(item => item.associatedWith === warning.id)
                .map(item => `<br>${escapeHtml(warningTypeLabel(item.type))}: ${escapeHtml(t(item.descriptionKey))}`).join("");
            return `<li>${escapeHtml(warningTypeLabel(warning.type))} — ${t("warningStatus")}${date}<br>${escapeHtml(coordinates)}${warning.descriptionKey ? `<br>${escapeHtml(t(warning.descriptionKey))}` : ""}${related}</li>`;
        }).join("");
        const obstacleRecords = option.verifiedObstacleFacts.map(fact => {
            const description = fact.details || fact.type || fact.severity || t("knownStairsObstacles");
            return `<li>${escapeHtml(description)}</li>`;
        }).join("");
        const obstacleRecordDetails = obstacleRecords
            ? `<ul>${obstacleRecords}</ul>`
            : `<p>${t(option.obstacleAuditComplete ? "noObstacleFound" : "noVerifiedObstacleRecords")}</p>`;
        const auditFacts = option.verifiedFacts.map(fact => {
            const description = fact.details || t("completeEvidence");
            return `<li>${escapeHtml(categoryLabel(fact.category))}: ${escapeHtml(description)}</li>`;
        }).join("");
        return `<article class="accessible-route-card${recommended ? " is-recommended" : ""}${option.index === selectedRouteIndex ? " is-selected" : ""}">
            <div class="route-card-heading"><h3>${t("routeCard", { route: routeNumber })}</h3>${recommended ? `<span class="route-badge">${t("recommendedFromEvidence")}</span>` : ""}</div>
            <label class="accessible-route-choice"><input type="radio" name="accessible-route-choice" value="${option.index}" aria-label="${t("selectRouteShort", { route: routeNumber })}" ${option.index === selectedRouteIndex ? "checked" : ""}> ${t("selectThisRoute")}</label>
            <dl class="route-facts">
                <div><dt>${t("distance")}</dt><dd>${formatRouteDistance(option.route.distance)}</dd></div>
                ${Number.isFinite(option.route.duration) ? `<div><dt>${t("estimatedTime")}</dt><dd>${formatRouteDuration(option.route.duration)}</dd></div>` : ""}
                <div><dt>${t("reportedRampCount")}</dt><dd>${ramps}</dd></div>
                <div><dt>${t("accessibilityCoverage")}</dt><dd>${option.dataCoveragePercent}%</dd></div>
            </dl>
            ${option.recommendationReliable ? "" : `<p class="route-warning" role="note">${t("routeCoverageWarning", { coverage: option.dataCoveragePercent })}</p>`}
            <details class="route-more-details">
                <summary>${t("moreDetails")}</summary>
                <div class="route-details-content">
                    <p><strong>${t("accessibilityScore")}:</strong> ${option.score}/100 (${option.dataCoveragePercent}% ${t("weightedCoverage")}). ${t("scoreInterpretation")}</p>
                    <p><strong>${t("scoringWeights")}:</strong> ${t("scoreWeights")} ${t("distanceScale")}</p>
                    <p>${t("routeCoverageWarning", { coverage: option.dataCoveragePercent })}</p>
                    <p>${t("reportedRampDetails", { count: ramps, verified: verifiedRamps })}</p>
                    <p>${t("reportedCrossingDetails", { count: crossings, verified: verifiedCrossings })}</p>
                    <p>${t("reportedUnderpassDetails", { count: underpasses })}</p>
                    <p>${t("obstacleAuditDetails", { count: verifiedObstacles, status: obstacleStatus })}</p>
                    <p>${t("verifiedAuditCounts", { ramps: verifiedRamps, crossings: verifiedCrossings, sidewalks: verifiedSidewalks })}</p>
                    <p><strong>${t("missingInfo")}:</strong> ${escapeHtml(unknownList)}</p>
                    <h4>${t("reportedWarningList")}</h4>
                    ${warningDetails ? `<ul>${warningDetails}</ul>` : `<p>${t("noReportedWarnings")}</p>`}
                    <h4>${t("verifiedObstacleRecords")}</h4>
                    ${obstacleRecordDetails}
                    <h4>${t("verifiedAuditFacts")}</h4>
                    ${auditFacts ? `<ul>${auditFacts}</ul>` : `<p>${t("noVerifiedAuditFacts")}</p>`}
                </div>
            </details>
        </article>`;
    }).join("");
}

function announceSelectedRoute(option, onEnd) {
    const duration = Number.isFinite(option.route.duration)
        ? t("spokenTimeEstimate", { duration: formatSpokenRouteDuration(option.route.duration) })
        : "";
    speakInstruction(t("routeFoundSpoken", {
        route: option.index + 1, distance: formatRouteDistance(option.route.distance), time: duration
    }), onEnd);
}

function selectRouteAlternative(index, announce = true, preserveProgress = false) {
    const option = availableRouteOptions.find(candidate => candidate.index === index);
    if (!option) return false;
    const previousStepIndex = currentStepIndex;
    const restoreRadioFocus = document.activeElement?.matches('input[name="accessible-route-choice"]');
    if (currentRoute) map.removeLayer(currentRoute);
    selectedRouteIndex = index;
    currentStepIndex = preserveProgress ? previousStepIndex : 0;
    const destination = locations[option.destinationKey];
    activeDestination = destination;
    currentRoute = L.geoJSON(option.route.geometry, {
        style: { color: "#159b96", weight: 6 }
    }).addTo(map);
    map.fitBounds(currentRoute.getBounds());

    const steps = option.route.legs.flatMap(leg => leg.steps);
    const snappedDestination = option.snappedDestination;
    routeLine = option.route.geometry.coordinates.map(([longitude, latitude]) => [latitude, longitude]);
    routeCumulativeMeters = [0];
    for (let pointIndex = 1; pointIndex < routeLine.length; pointIndex += 1) {
        routeCumulativeMeters.push(routeCumulativeMeters[pointIndex - 1] + distanceInMeters(routeLine[pointIndex - 1], routeLine[pointIndex]));
    }
    routeLineIndex = 0;
    routeWarningPins = accessibilityWarnings.map(warning => {
        if (warning.routeRelevant === false || !warningCoordinates(warning).length) return null;
        const onRouteDistance = distanceFromWarningToRouteMeters(warning, option.route.geometry.coordinates);
        const anchor = warningAnchor(warning);
        const projection = anchor ? projectOntoRoute(anchor, 0, true) : null;
        return projection && onRouteDistance <= 25 ? { warning, progress: projection.progress, anchor } : null;
    }).filter(Boolean);
    routeStepPoints = steps.map(step => step.maneuver?.location
        ? [step.maneuver.location[1], step.maneuver.location[0]]
        : null);
    const arrivalPoint = [snappedDestination[1], snappedDestination[0]];
    if (routeStepPoints.length) routeStepPoints[routeStepPoints.length - 1] = arrivalPoint;
    routeSteps = steps.map(step => getLocalizedRouteInstruction(step, option.destinationKey));
    routeStepIsStraight = steps.map(step => {
        const maneuver = step.maneuver || {};
        const type = maneuver.type || "continue";
        const modifier = maneuver.modifier || "straight";
        // Every stretch of walking between two instructions is announced with its length.
        return type !== "arrive";
    });
    routeWalkSecondsPerMeter = (Number.isFinite(option.route.duration) && Number.isFinite(option.route.distance) && option.route.distance > 0)
        ? option.route.duration / option.route.distance
        : null;
    if (!routeSteps.length) {
        routeSteps = [t("arrival", { destination: getDestinationLabel(option.destinationKey) })];
        routeStepIsStraight = [false];
        routeStepPoints = [arrivalPoint];
    }
    renderStepByStepList();
    routeStepProgressMeters = [];
    let stepSearchIndex = 0;
    routeStepPoints.forEach(point => {
        const projection = point ? projectOntoRoute(point, stepSearchIndex, true) : null;
        routeStepProgressMeters.push(projection?.progress ?? (routeStepProgressMeters.at(-1) || 0));
        if (projection) stepSearchIndex = projection.index;
    });
    offRouteReadings = 0;
    lastTurnHintStep = -1;
    currentStepIndex = Math.min(currentStepIndex, Math.max(routeSteps.length - 1, 0));
    if (preserveProgress && routeSteps[currentStepIndex]) {
        instructionElement.textContent = routeSteps[currentStepIndex];
        progressElement.textContent = t("stepProgress", { current: currentStepIndex + 1, total: routeSteps.length });
    renderStepByStepList();
    }
    destinationMarkers[option.destinationKey].openPopup();
    calculatedDestinationKey = option.destinationKey;
    statusElement.textContent = t("routeDisplayed", {
        route: index + 1,
        startingPoint: option.startLabel || getStartingPointLabel(option.startKey || routeStartKey),
        destination: getDestinationLabel(option.destinationKey)
    });
    renderRouteComparison();
    if (restoreRadioFocus) {
        accessibleRouteResults.querySelector(`input[name="accessible-route-choice"][value="${index}"]`)?.focus();
    }
    if (announce) announceSelectedRoute(option);
    return true;
}

accessibleRouteResults.addEventListener("change", event => {
    if (event.target.matches('input[name="accessible-route-choice"]')) {
        selectRouteAlternative(Number(event.target.value));
    }
});

function finishNavigation() {
    const activeDestinationKey = Object.keys(locations).find(key => locations[key] === activeDestination);
    const arrivalMessage = activeDestinationKey
        ? t("arrival", { destination: getDestinationLabel(activeDestinationKey) })
        : t("arrivalGeneric");
    instructionElement.textContent = arrivalMessage;
    progressElement.textContent = t("destinationReached");
    speakInstruction(arrivalMessage);
    setNavigationActive(false);
    stopLiveLocation();
}

function advanceNavigationFromLocation(coords, routeProgress = null) {
    if (!navigationActive) return;
    while (currentStepIndex < routeSteps.length - 1) {
        const nextPoint = routeStepPoints[currentStepIndex + 1];
        const pointDistance = nextPoint ? distanceInMeters(coords, nextPoint) : Infinity;
        const stepProgress = routeStepProgressMeters[currentStepIndex + 1];
        const reachedByProgress = Number.isFinite(routeProgress) && Number.isFinite(stepProgress) && routeProgress >= stepProgress - 18;
        if (pointDistance > 35 && !reachedByProgress) break;
        currentStepIndex += 1;
        showCurrentStep();
    }
    const finalPoint = routeStepPoints.at(-1);
    if (finalPoint && distanceInMeters(coords, finalPoint) <= 25) finishNavigation();
}

function updateHeading(coords, fix) {
    if (Number.isFinite(fix.heading) && fix.heading >= 0 && Number.isFinite(fix.speed) && fix.speed > 0.8) {
        walkHeading = fix.heading;
    } else if (lastMovementFix) {
        const moved = distanceInMeters(lastMovementFix.coords, coords);
        const elapsed = (fix.timestamp - lastMovementFix.timestamp) / 1000;
        if (moved >= 6 && elapsed > 0 && elapsed <= 30) walkHeading = bearingDegrees(lastMovementFix.coords, coords);
    }
    lastMovementFix = { coords: [...coords], timestamp: fix.timestamp };
}

function announceApproachingAccessibilityWarning(coords, progressMeters) {
    if (window.speechSynthesis?.speaking) return false;
    const approaching = routeWarningPins.find(item => {
        if (announcedAccessibilityWarningIds.has(item.warning.id)) return false;
        const distanceAhead = item.progress - progressMeters;
        return distanceAhead >= -12 && distanceAhead <= 35 && distanceInMeters(coords, item.anchor) <= 35;
    });
    if (!approaching) return false;
    announcedAccessibilityWarningIds.add(approaching.warning.id);
    const associatedMessages = accessibilityWarnings
        .filter(item => item.associatedWith === approaching.warning.id && item.voiceMessageKey)
        .map(item => t(item.voiceMessageKey));
    speakInstruction([warningVoiceMessage(approaching.warning.type), ...associatedMessages].join(" "));
    return true;
}

function guideWalking(coords, fix) {
    if (!navigationActive || routeLine.length < 2) return;
    const projection = projectOntoRoute(coords, routeLineIndex);
    if (!projection) return;
    let advancedStep = false;
    let announcedUpcoming = false;
    routeLineIndex = projection.index;
    if (projection.distance > OFF_ROUTE_DISTANCE_METERS) {
        offRouteReadings += 1;
        if (offRouteReadings >= OFF_ROUTE_READINGS_REQUIRED) recalculateFromHere();
        return;
    }
    offRouteReadings = 0;

    while (currentStepIndex < routeSteps.length - 1) {
        const nextIndex = currentStepIndex + 1;
        const stepDistance = routeStepProgressMeters[nextIndex] - projection.progress;
        if (!Number.isFinite(stepDistance) || stepDistance > 18) break;
        currentStepIndex = nextIndex;
        advancedStep = true;
        showCurrentStep();
    }

    announceApproachingAccessibilityWarning(coords, projection.progress);

    const upcomingIndex = currentStepIndex + 1;
    const upcomingDistance = routeStepProgressMeters[upcomingIndex] - projection.progress;
    if (!advancedStep && !window.speechSynthesis?.speaking && upcomingIndex < routeSteps.length && upcomingDistance > 0 && upcomingDistance <= 80 && lastTurnHintStep !== upcomingIndex) {
        lastTurnHintStep = upcomingIndex;
        announcedUpcoming = true;
        speakInstruction(t("upcomingTurn", {
            distance: formatRouteDistance(upcomingDistance),
            instruction: routeSteps[upcomingIndex]
        }));
    }

    // A low-frequency heading cue is only given when both movement heading and
    // a projected route direction are available; it does not alter the route.
    if (!announcedUpcoming && walkHeading !== null && Date.now() - lastCorrectionAt > 30000 && !window.speechSynthesis?.speaking) {
        const target = pointAlongRoute(projection.progress + 25);
        if (target) {
            const delta = ((bearingDegrees(coords, target) - walkHeading + 540) % 360) - 180;
            if (Math.abs(delta) > 65) {
                lastCorrectionAt = Date.now();
                speakInstruction(t(delta < 0 ? "routeCorrectionLeft" : "routeCorrectionRight"));
            }
        }
    }
    advanceNavigationFromLocation(coords, projection.progress);
}

function processNavigationFix(coords, fix) {
    const now = Date.now();
    const accuracy = Number(fix.accuracy);
    const timestamp = Number(fix.timestamp);
    if (!Number.isFinite(accuracy) || accuracy > MAX_GUIDANCE_GPS_ACCURACY_METERS || !Number.isFinite(timestamp) || now - timestamp > 15000) {
        offRouteReadings = 0;
        // Never stay silent while the signal is poor: tell the walker.
        if (!weakGpsSince) weakGpsSince = now;
        if (now - weakGpsSince > 20000 && now - lastWeakGpsWarningAt > 45000) {
            lastWeakGpsWarningAt = now;
            speakInstruction(t("gpsWeakSignal"));
        }
        return;
    }
    weakGpsSince = 0;
    if (lastReliableGpsFix) {
        const elapsed = Math.max(0.1, (timestamp - lastReliableGpsFix.timestamp) / 1000);
        const moved = distanceInMeters(lastReliableGpsFix.coords, coords);
        const plausibleLimit = Math.max(100, (Number.isFinite(fix.speed) && fix.speed > 0 ? fix.speed : 3) * elapsed * 2 + accuracy + lastReliableGpsFix.accuracy);
        if (elapsed <= 15 && moved > plausibleLimit) return;
    }
    lastReliableGpsFix = { coords: [...coords], accuracy, timestamp };
    updateHeading(coords, { ...fix, timestamp });
    guideWalking(coords, fix);
}

async function recalculateFromHere() {
    if (!navigationActive || recalculatingRoute || !lastReliableGpsFix) return;
    const now = Date.now();
    if (now - lastRecalculationAt < OFF_ROUTE_RECALCULATION_COOLDOWN_MS) return;
    recalculatingRoute = true;
    lastRecalculationAt = now;
    offRouteReadings = 0;
    statusElement.textContent = t("offRouteRecalculating");
    speakInstruction(t("offRouteRecalculating"));
    try {
        const success = await calculateRoute({
            announce: false,
            startCoords: lastReliableGpsFix.coords,
            preserveCurrentRouteOnFailure: true
        });
        if (!success) throw new Error(t("routeFailedVoice"));
        currentStepIndex = 0;
        lastTurnHintStep = -1;
        statusElement.textContent = t("routeRecalculated");
        speakInstruction(t("routeRecalculated"), () => showCurrentStep());
    } catch (error) {
        console.error("[AccessKayseri] pedestrian route recalculation failed", error);
        setNavigationActive(false);
        stopLiveLocation();
        statusElement.textContent = t("offRouteRecalculationFailed");
        speakInstruction(t("offRouteRecalculationFailed"));
    } finally {
        recalculatingRoute = false;
    }
}

function startLiveLocation() {
    if (locationWatchId !== null) return true;
    if (!navigator.geolocation) {
        statusElement.textContent = t("locationUnsupported");
        return false;
    }
    locationWatchId = navigator.geolocation.watchPosition(
        position => {
            const coords = [position.coords.latitude, position.coords.longitude];
            displayCurrentLocation(coords, {
                accuracy: position.coords.accuracy,
                heading: position.coords.heading,
                speed: position.coords.speed,
                timestamp: position.timestamp
            });
        },
        error => {
            console.warn("[AccessKayseri] live GPS error", { code: error.code, message: error.message });
            if (error.code === error.PERMISSION_DENIED) {
                statusElement.textContent = t("locationDenied");
                stopLiveLocation();
                speakInstruction(t("locationDenied"));
                setNavigationActive(false);
            } else if (error.code === error.POSITION_UNAVAILABLE) {
                statusElement.textContent = t("locationGenericError");
            } else if (error.code === error.TIMEOUT) {
                statusElement.textContent = t("locationTimeout");
            }
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 }
    );
    return true;
}

async function keepScreenAwake() {
    if (!navigationActive || document.visibilityState !== "visible" || !("wakeLock" in navigator) || wakeLock) return;
    try {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
    } catch (error) {
        console.info("[AccessKayseri] screen wake lock unavailable", error.name);
    }
}

function releaseScreenWakeLock() {
    if (!wakeLock) return;
    const activeLock = wakeLock;
    wakeLock = null;
    activeLock.release().catch(error => console.info("[AccessKayseri] wake lock release failed", error));
}

document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && navigationActive) keepScreenAwake();
    else if (!navigationActive) releaseScreenWakeLock();
});

function stopLiveLocation() {
    if (locationWatchId !== null) {
        navigator.geolocation?.clearWatch(locationWatchId);
        locationWatchId = null;
    }
    offRouteReadings = 0;
    releaseScreenWakeLock();
}

locationButton.addEventListener("click", async function() {
    locationButton.disabled = true;
    statusElement.textContent = t("findLocationStatus");
    try {
        const coords = await getCurrentLocation();
        displayCurrentLocation(coords);
        statusElement.textContent = t("locationFound");
        speakAssistant(await describeMyLocation(coords));
    } catch (error) {
        statusElement.textContent = error.message;
    } finally {
        locationButton.disabled = false;
    }
});

let speechPauseTimer = null;

function cancelCurrentSpeech() {
    speechSequenceId += 1;
    if (speechPauseTimer !== null) {
        window.clearTimeout(speechPauseTimer);
        speechPauseTimer = null;
    }
    if ("speechSynthesis" in window) window.speechSynthesis.cancel();
    setSpeechLiveAnnouncementsMuted(false);
}

function splitSpeechIntoSentences(text) {
    const sentences = [];
    let start = 0;
    for (let i = 0; i < text.length; i += 1) {
        if (!".!?".includes(text[i]) || !/\s/.test(text[i + 1] || "")) continue;
        let next = i + 1;
        while (/\s/.test(text[next] || "")) next += 1;
        while (["\"", "'", "”", "’", ")", "]"].includes(text[next])) next += 1;
        if (next < text.length && /\p{Lu}/u.test(text[next])) {
            sentences.push(text.slice(start, i + 1).trim());
            start = next;
            i = next - 1;
        }
    }
    if (text.slice(start).trim()) sentences.push(text.slice(start).trim());
    return sentences.length ? sentences : [text];
}

function speakWithSelectedVoice(text, onEnd) {
    cancelCurrentSpeech();
    if (!("speechSynthesis" in window)) {
        if (onEnd) onEnd();
        return false;
    }
    const voice = findSynthesisVoice(); // may be null: the browser then uses its own default voice

    const sequenceId = speechSequenceId;
    const parts = splitSpeechIntoSentences(text);
    let partIndex = 0;
    setSpeechLiveAnnouncementsMuted(true);
    const speakNextPart = () => {
        if (sequenceId !== speechSequenceId) return;
        const utterance = new SpeechSynthesisUtterance(parts[partIndex]);
        utterance.lang = (voice && voice.lang) || (selectedLanguage === "tr" ? "tr-TR" : "en-US");
        if (voice) utterance.voice = voice;
        utterance.rate = 1;
        utterance.pitch = 1;
        let started = false;
        // If the phone accepts the speech but never plays it, say so on screen and keep the flow going.
        const silenceTimer = window.setTimeout(() => {
            if (started || sequenceId !== speechSequenceId) return;
            console.warn("[AccessKayseri] speech did not start");
            statusElement.textContent = t("speechNotPlaying");
            window.speechSynthesis.cancel();
            setSpeechLiveAnnouncementsMuted(false);
            if (onEnd) onEnd();
        }, 4000);
        utterance.onstart = () => { started = true; window.clearTimeout(silenceTimer); };
        utterance.onend = () => {
            window.clearTimeout(silenceTimer);
            if (sequenceId !== speechSequenceId) return;
            partIndex += 1;
            if (partIndex < parts.length) {
                speechPauseTimer = window.setTimeout(() => {
                    speechPauseTimer = null;
                    speakNextPart();
                }, 180);
            } else {
                setSpeechLiveAnnouncementsMuted(false);
                if (onEnd) onEnd();
            }
        };
        utterance.onerror = event => {
            window.clearTimeout(silenceTimer);
            if (sequenceId !== speechSequenceId) return;
            setSpeechLiveAnnouncementsMuted(false);
            if (event.error !== "canceled" && event.error !== "interrupted") {
                console.error("[AccessKayseri] speech synthesis failed", event.error);
                statusElement.textContent = t("speechFailed");
            }
            if (onEnd) onEnd();
        };
        window.speechSynthesis.speak(utterance);
    };
    speakNextPart();
    return true;
}

function speakInstruction(text, onEnd) {
    lastSpokenText = text;
    speakWithSelectedVoice(text, onEnd);
}


function renderExactLocationReadout(coords, accuracy = null) {
    const el = document.getElementById("exactLocationReadout");
    if (!el || !Array.isArray(coords) || coords.length < 2) return;
    const lat = Number(coords[0]).toFixed(6);
    const lon = Number(coords[1]).toFixed(6);
    const accText = Number.isFinite(accuracy) ? ` (±${Math.round(accuracy)} m)` : "";
    const label = selectedLanguage === "tr" ? "Tam Konumunuz" : "Exact Location";
    el.textContent = `${label}: ${lat}, ${lon}${accText}`;
}

function renderStepByStepList() {
    const listEl = document.getElementById("stepByStepList");
    if (!listEl) return;
    listEl.innerHTML = "";
    if (!Array.isArray(routeSteps) || !routeSteps.length) return;
    routeSteps.forEach((stepText, idx) => {
        const li = document.createElement("li");
        li.textContent = stepText;
        if (idx === currentStepIndex) li.classList.add("is-active-step");
        li.addEventListener("click", () => {
            currentStepIndex = idx;
            showCurrentStep();
        });
        listEl.appendChild(li);
    });
}

// How long the walker will keep going straight during this step (distance + estimated time).
function straightWalkClause(index) {
    if (!routeStepIsStraight[index]) return "";
    const start = routeStepProgressMeters[index];
    const end = routeStepProgressMeters[index + 1];
    if (!Number.isFinite(start) || !Number.isFinite(end)) return "";
    const meters = end - start;
    if (meters <= 0) return "";
    const secondsPerMeter = routeWalkSecondsPerMeter && routeWalkSecondsPerMeter > 0 ? routeWalkSecondsPerMeter : 0.77;
    const seconds = meters * secondsPerMeter;
    const time = seconds >= 30
        ? t("straightTime", { duration: formatSpokenRouteDuration(seconds) })
        : t("straightTimeShort");
    return t("straightFor", { distance: spokenDistance(meters), time });
}

function straightSuffix(index) {
    const clause = straightWalkClause(index);
    return clause ? ` ${clause}` : "";
}

// What is spoken when a step becomes active: its number, the instruction, and how long to walk straight.
function stepSpeechText(index) {
    const step = routeSteps[index];
    if (!step) return "";
    return [
        t("stepReminder", { current: index + 1, total: routeSteps.length }),
        step,
        straightWalkClause(index)
    ].filter(Boolean).join(" ");
}

function showCurrentStep() {
    const step = routeSteps[currentStepIndex];
    if (!step) return;

    instructionElement.textContent = step;
    progressElement.textContent = t("stepProgress", { current: currentStepIndex + 1, total: routeSteps.length });
    speakInstruction(stepSpeechText(currentStepIndex));
}

function setNavigationActive(active) {
    navigationActive = active;
    startButton.disabled = active;
    nextButton.disabled = !active;
    repeatButton.disabled = !active;
    stopButton.disabled = !active;
    if (active) keepScreenAwake();
    else releaseScreenWakeLock();
}

function speakAssistant(text, onEnd, remember = true) {
    statusElement.textContent = text;
    if (remember) lastSpokenText = text;
    return speakWithSelectedVoice(text, onEnd);
}

function getSpeechRecognitionConstructor() {
    return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

function setVoiceAssistantListening(listening) {
    voiceListening = listening;
    voiceAssistantButton.setAttribute("aria-pressed", String(listening));
    voiceAssistantButton.querySelector("[data-i18n='voiceAssistantButton']").textContent = listening
        ? (selectedLanguage === "tr" ? "Dinleniyor" : "Listening")
        : t("voiceAssistantButton");
    voiceAssistantButton.setAttribute("aria-label", listening ? t("voiceButtonStopLabel") : t("voiceButtonLabel"));
}

function prepareSpeechRecognition() {
    const Recognition = getSpeechRecognitionConstructor();
    if (!Recognition) return false;
    if (voiceRecognition) return true;

    voiceRecognition = new Recognition();
    voiceRecognition.lang = selectedLanguage === "tr" ? "tr-TR" : "en-US";
    voiceRecognition.continuous = false;
    voiceRecognition.interimResults = false;
    voiceRecognition.maxAlternatives = 1;
    voiceRecognition.onstart = () => {
        voiceStarting = false;
        recognitionTranscript = "";
        recognitionError = "";
        setVoiceAssistantListening(true);
        voiceAssistantHelp.textContent = t("voiceAssistantListeningHelp");
    };
    voiceRecognition.onresult = event => {
        const result = event.results[event.results.length - 1];
        if (result?.isFinal) recognitionTranscript = result[0].transcript.trim();
        console.info("[AccessKayseri] voice command recognized", recognitionTranscript);
    };
    voiceRecognition.onerror = event => {
        recognitionError = event.error || "unknown";
        console.warn("[AccessKayseri] speech recognition error", recognitionError);
    };
    voiceRecognition.onend = () => {
        voiceStarting = false;
        setVoiceAssistantListening(false);
        voiceAssistantHelp.textContent = t("voiceAssistantHelp");
        const transcript = recognitionTranscript;
        const error = recognitionError;
        recognitionTranscript = "";
        recognitionError = "";
        if (languageSwitchStoppingRecognition) {
            languageSwitchStoppingRecognition = false;
            speakAssistant(t("languageChanged"));
            return;
        }
        if (error) {
            const messages = {
                "not-allowed": "micDenied", "service-not-allowed": "recognitionServiceDenied",
                "audio-capture": "micUnavailable", "no-speech": "noSpeech",
                network: "speechNetwork", aborted: "listeningStopped"
            };
            speakAssistant(t(messages[error] || "recognitionFailed"));
            return;
        }
        if (transcript) {
            if (tapToTalkEnabled) handleVoiceCommand(transcript);
            else speakAssistant(t("listeningStopped"), () => handleVoiceCommand(transcript), false);
        } else {
            speakAssistant(`${t("listeningStopped")} ${t("noSpeech")}`, null, false);
        }
    };
    return true;
}

function normalizeVoiceText(text) {
    return text.toLocaleLowerCase(selectedLanguage === "tr" ? "tr-TR" : "en-US")
        .replace(/[’'.,!?;:]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

function matchVoiceLocation(text) {
    if (selectedLanguage === "tr") {
        if (text.includes("mevcut konum") || text.includes("şu anki konum") || text.includes("su anki konum")) return "currentLocation";
        if (text.includes("öğrenci köy") || text.includes("öğrenci yurdu")) return "studentVillage";
        if (text.includes("cumhuriyet") || text.includes("meydan")) return "cumhuriyet";
        if (text.includes("hastane")) return "hospital";
        if (text.includes("forum")) return "forum";
        if (text.includes("sümer kamp") || text.includes("sumer kamp") || text.includes("sümer ünivers") || text.includes("sumer univers") || text.includes("agü sümer") || text.includes("agu sumer") || text.includes("kampüs") || text.includes("kampus")) return "campus";
    } else {
        if (text.includes("my current location") || text.includes("current location")) return "currentLocation";
        if (text.includes("student village") || text.includes("student dorm") || text.includes("agu student")) return "studentVillage";
        if (text.includes("cumhuriyet") || text.includes("square")) return "cumhuriyet";
        if (text.includes("hospital") || text.includes("clinic")) return "hospital";
        if (text.includes("forum")) return "forum";
        if (text.includes("sumer campus") || text.includes("agu campus") || text.includes("sumer university") || text.includes("campus")) return "campus";
    }
    return null;
}

function isStartingPointVoiceCommand(text) {
    if (selectedLanguage === "tr") {
        return text.includes("başlangıç") || text.includes("baslangic") || text.includes("başla") || text.includes("basla") || text.includes("konumumdan");
    }
    return text.includes("start from") || text.includes("start at") || text.includes("starting point") || text.includes("starting from") || text.includes("begin from") || text.startsWith("from ");
}

function voiceLocationName(key) {
    return key === "currentLocation" ? t("currentLocationOption") : getDestinationLabel(key);
}

async function announceVoiceRouteReady() {
    const startKey = startingPointSelect.value;
    const destinationKey = destinationSelect.value;
    if (!startKey || !destinationKey || confirmedStartKey !== startKey || confirmedDestinationKey !== destinationKey) {
        if (confirmedStartKey !== startKey) {
            assistantPendingSelection = { type: "start", key: startKey };
            askAndListen(t("startPointConfirmation", { location: voiceLocationName(startKey) }));
        } else if (destinationKey && confirmedDestinationKey !== destinationKey) {
            assistantPendingSelection = { type: "destination", key: destinationKey };
            askAndListen(t("helpDestinationConfirm", { destination: getDestinationLabel(destinationKey) }));
        } else {
            speakAssistant(t("helpCommands"));
        }
        return false;
    }
    const routeReady = await calculateRoute({ announce: false });
    if (routeReady) {
        const selected = availableRouteOptions.find(option => option.index === selectedRouteIndex);
        if (selected) {
            askAndListen(t("routeReady", {
                distance: formatRouteDistance(selected.route.distance),
                time: Number.isFinite(selected.route.duration)
                    ? t("spokenTimeEstimate", { duration: formatSpokenRouteDuration(selected.route.duration) })
                    : "",
            }));
        } else {
            askAndListen(t("routeReadyBasic"));
        }
    } else {
        speakAssistant(t("routeFailedVoice"));
    }
}

async function acceptVoiceSelection() {
    const selection = assistantPendingSelection;
    if (!selection) return;
    assistantPendingSelection = null;
    if (selection.type === "start") {
        if (selection.key !== "currentLocation" && selection.key === destinationSelect.value) {
            speakAssistant(t("locationConflict"));
            return;
        }
        startingPointSelect.value = selection.key;
        startingPointSelect.dispatchEvent(new Event("change", { bubbles: true }));
        confirmedStartKey = selection.key;
        speakAssistant(t("startPointSelected", { location: voiceLocationName(selection.key) }));
        if (destinationSelect.value && confirmedDestinationKey === destinationSelect.value) {
            await announceVoiceRouteReady();
        } else {
            askAndListen(t("startPointNeedsDestination"));
        }
        return;
    }

    if (selection.key === startingPointSelect.value) {
        speakAssistant(t("locationConflict"));
        return;
    }
    destinationSelect.value = selection.key;
    destinationSelect.dispatchEvent(new Event("change", { bubbles: true }));
    confirmedDestinationKey = selection.key;
    if (confirmedStartKey !== startingPointSelect.value) {
        assistantPendingSelection = { type: "start", key: startingPointSelect.value };
        askAndListen(t("startPointConfirmation", { location: voiceLocationName(startingPointSelect.value) }));
    } else {
        speakAssistant(t("destinationConfirmed", { destination: getDestinationLabel(selection.key) }));
        await announceVoiceRouteReady();
    }
}

// "Take me to the hospital": no questions. Start from where you are standing and begin guiding.

async function planAndAnnounceFromCurrentLocation(destinationKey, { startNavigationAfter = false } = {}) {
    if (!destinationKey || !locations[destinationKey]) return false;
    startingPointSelect.value = "currentLocation";
    confirmedStartKey = "currentLocation";
    confirmedDestinationKey = destinationKey;
    syncLocationChoiceOptions();

    statusElement.textContent = t("findLocationStatus");
    speakInstruction(t("gettingLocation"));

    let coords;
    try {
        coords = await getCurrentLocation();
    } catch (error) {
        statusElement.textContent = error.message;
        speakInstruction(error.message);
        return false;
    }

    displayCurrentLocation(coords);
    renderExactLocationReadout(coords, lastLocationAccuracy);

    const locationDesc = await describeMyLocation(coords, false);
    const spokenLocation = locationDesc || t("currentLocation", {
        lat: coords[0].toFixed(5),
        lon: coords[1].toFixed(5)
    });

    const ok = await calculateRoute({
        announce: false,
        startCoords: coords
    });
    if (!ok) {
        speakAssistant(`${spokenLocation} ${t("routeFailedVoice")}`);
        return false;
    }

    const chosen = availableRouteOptions.find(option => option.index === selectedRouteIndex);
    const summaryText = chosen
        ? t("routeSummaryStart", {
            destination: getDestinationLabel(destinationKey),
            distance: spokenDistance(chosen.route.distance),
            time: Number.isFinite(chosen.route.duration)
                ? t("spokenTimeEstimate", { duration: formatSpokenRouteDuration(chosen.route.duration) })
                : ""
        })
        : "";

    const stepsSpeech = routeSteps.length
        ? [t("allStepsIntro"), ...routeSteps.map((step, i) => `${t("stepNumber", { n: i + 1 })} ${step}${straightSuffix(i)}`)].join(" ")
        : "";

    const fullSpeech = [spokenLocation, summaryText, stepsSpeech].filter(Boolean).join(" ");

    if (startNavigationAfter) {
        lastReliableGpsFix = null;
        lastMovementFix = null;
        walkHeading = null;
        announcedAccessibilityWarningIds.clear();
        currentStepIndex = 0;
        setNavigationActive(true);
        startLiveLocation();
        statusElement.textContent = t("navigationStarted");
        speakInstruction(fullSpeech, () => showCurrentStep());
    } else {
        speakAssistant(fullSpeech);
    }
    return true;
}

async function goToVoiceDestination(destinationKey) {
    if (navigationActive) {
        cancelCurrentSpeech();
        stopLiveLocation();
        setNavigationActive(false);
    }
    startingPointSelect.value = "currentLocation";
    destinationSelect.value = destinationKey;
    confirmedStartKey = "currentLocation";
    confirmedDestinationKey = destinationKey;
    assistantPendingSelection = null;
    syncLocationChoiceOptions();
    await planAndAnnounceFromCurrentLocation(destinationKey, { startNavigationAfter: true });
}

async function handleVoiceCommand(rawText) {
    const command = normalizeVoiceText(rawText);
    const isTurkish = selectedLanguage === "tr";
    if (!command) {
        askAndListen(t("noCommand"));
        return;
    }
    if (assistantPendingSelection) {
        const pendingType = assistantPendingSelection.type;
        const confirmed = isTurkish
            ? /\b(evet|doğru|onaylıyorum|aynen)\b/.test(command)
            : /\b(yes|correct|confirm)\b/.test(command);
        const rejected = isTurkish
            ? /\b(hayır|hayir|yanlış|degil|değil)\b/.test(command)
            : /\b(no|wrong|cancel)\b/.test(command);
        if (confirmed) {
            await acceptVoiceSelection();
            return;
        }
        if (rejected) {
            assistantPendingSelection = null;
            if (pendingType === "destination") confirmedDestinationKey = null;
            if (pendingType === "start") confirmedStartKey = null;
            askAndListen(t(pendingType === "start" ? "startPointRejected" : "destinationRejected"));
            return;
        }
        askAndListen(t("confirmPrompt"));
        return;
    }
    const voiceLocationKey = matchVoiceLocation(command);
    if (voiceLocationKey && (isStartingPointVoiceCommand(command) || voiceLocationKey === "currentLocation")) {
        assistantPendingSelection = { type: "start", key: voiceLocationKey };
        confirmedStartKey = null;
        askAndListen(t("startPointConfirmation", { location: voiceLocationName(voiceLocationKey) }));
        return;
    }
    if (isTurkish ? command.includes("yardım") || command.includes("yardim") : command.includes("help")) {
        speakAssistant(t("helpCommands"));
        return;
    }
    // "Next": move to the next instruction by voice (useful when the GPS signal is weak).
    if (navigationActive && (isTurkish
        ? /^(sonraki|sonraki adım|sonraki adim|ileri)$/.test(command)
        : /^(next|next step)$/.test(command))) {
        nextButton.click();
        return;
    }
    if (isTurkish
        ? command.includes("tekrar et") || command.includes("tekrarlar mısın") || command.includes("tekrarlar misin")
        : command.includes("repeat")) {
        const repeated = lastSpokenText;
        speakAssistant(repeated || t("noRepeat"), null, false);
        return;
    }
    const readStepsCommand = isTurkish
        ? /(tüm adımlar|tum adimlar|adımları oku|adimlari oku|tüm yönergeler|yol tarifi)/.test(command)
        : /(all steps|all directions|full route|read (the )?(route|steps|directions)|list (the )?(steps|directions))/.test(command);
    if (readStepsCommand) {
        if (!routeSteps.length) {
            speakAssistant(t("noRouteYet"));
        } else {
            speakAssistant([t("allStepsIntro"), ...routeSteps.map((step, index) => `${t("stepNumber", { n: index + 1 })} ${step}${straightSuffix(index)}`)].join(" "));
        }
        return;
    }
    if (isTurkish
        ? command.includes("neredeyim") || command.includes("konumum")
        : command.includes("where am i") || command.includes("my location")) {
        try {
            speakAssistant(t("gettingLocation"), null, false);
            // While walking, the live GPS position is fresh; otherwise take a new reading.
            const coords = navigationActive && userCoords ? userCoords : await getCurrentLocation();
            displayCurrentLocation(coords);
            speakAssistant(await describeMyLocation(coords));
        } catch (error) {
            speakAssistant(error && error.message ? error.message : t("locationUnavailableVoice"));
        }
        return;
    }
    const startNavigationCommand = isTurkish
        ? /^(başlat|baslat|navigasyonu başlat|navigasyonu baslat)$/.test(command)
        : /^(start|begin|start navigation|begin navigation)$/.test(command);
    if (startNavigationCommand) {
        const selectedKey = destinationSelect.value;
        if (!currentRoute || !selectedKey || calculatedDestinationKey !== selectedKey ||
            calculatedStartKey !== startingPointSelect.value || confirmedDestinationKey !== selectedKey ||
            confirmedStartKey !== startingPointSelect.value) {
            speakAssistant(t("startNeedsConfirmedRoute"));
            return;
        }
        speakAssistant(t("startingNavigationVoice"), () => startButton.click());
        return;
    }
    if (isTurkish ? /\b(durdur|dur)\b/.test(command) : /\b(pause|stop)\b/.test(command)) {
        if (!navigationActive) {
            speakAssistant(t("navigationNotActive"));
            return;
        }
        stopLiveLocation();
        setNavigationActive(false);
        speakAssistant(t("navigationPausedVoice"));
        return;
    }
    if (isTurkish
        ? command.includes("devam et") || command.includes("sürdür") || command.includes("surdur")
        : command.includes("resume") || command.includes("continue")) {
        if (!routeSteps.length || navigationActive) {
            speakAssistant(t(navigationActive ? "navigationAlreadyActive" : "noRouteToResume"));
            return;
        }
        setNavigationActive(true);
        startLiveLocation();
        speakAssistant(t("navigationResumed"), () => showCurrentStep());
        return;
    }
    if (isTurkish ? command.includes("iptal et") || command === "iptal" : command.includes("cancel")) {
        stopLiveLocation();
        cancelCurrentSpeech();
        setNavigationActive(false);
        clearRoutePreview();
        activeDestination = null;
        confirmedDestinationKey = null;
        speakAssistant(t("navigationCancelled"));
        return;
    }
    const destinationKey = voiceLocationKey;
    if (destinationKey && tapToTalkEnabled) {
        await goToVoiceDestination(destinationKey);
        return;
    }
    if (destinationKey) {
        confirmedDestinationKey = null;
        if (destinationKey === startingPointSelect.value) {
            speakAssistant(t("locationConflict"));
            return;
        }
        assistantPendingSelection = { type: "destination", key: destinationKey };
        askAndListen(t("helpDestinationConfirm", { destination: getDestinationLabel(destinationKey) }));
        return;
    }
    askAndListen(t("helpUnknown"));
}

function startListeningNow() {
    if (voiceListening || !voiceRecognition) return;
    try {
        voiceRecognition.lang = selectedLanguage === "tr" ? "tr-TR" : "en-US";
        voiceRecognition.start();
    } catch (error) {
        voiceStarting = false;
        setVoiceAssistantListening(false);
        speakAssistant(error.name === "NotAllowedError" ? t("micDenied") : t("micStartFailed"));
    }
}

// Speak a question, then start listening for the answer without any tap.
function askAndListen(text) {
    return speakAssistant(text, () => {
        if (!tapToTalkEnabled || voiceListening || autoListenCount >= 4) return;
        if (!getSpeechRecognitionConstructor() || !prepareSpeechRecognition()) return;
        autoListenCount += 1;
        voiceStarting = true;
        startListeningNow();
    });
}

function activateVoiceAssistant(source = "button") {
    const fromScreen = source === "screen";
    if (fromScreen) autoListenCount = 0;
    if (voiceListening && voiceRecognition) {
        voiceRecognition.stop();
        return;
    }
    if (voiceStarting) {
        if (!fromScreen) return;
        // Another tap while the assistant is still talking: skip the announcement and listen now.
        cancelCurrentSpeech();
        startListeningNow();
        return;
    }
    if (!getSpeechRecognitionConstructor()) {
        speakAssistant(t("recognitionUnavailable"));
        return;
    }
    if (!("speechSynthesis" in window)) {
        speakAssistant(t("speechUnavailable"));
        return;
    }
    if (!prepareSpeechRecognition()) return;
    const introKey = `accessKayseriVoiceIntroSeen:${selectedLanguage}`;
    let introSeen = voiceIntroSeenThisSession.has(selectedLanguage);
    try { introSeen = introSeen || localStorage.getItem(introKey) === "true"; } catch (_) { /* Optional persistence. */ }
    if (!introSeen) {
        voiceIntroSeenThisSession.add(selectedLanguage);
        try { localStorage.setItem(introKey, "true"); } catch (_) { /* Remember for this page session only. */ }
        voiceStarting = true;
        voiceAssistantHelp.textContent = t("voiceAssistantPreparing");
        speakAssistant(t("intro"), () => {
            if (tapToTalkEnabled) {
                startListeningNow(); // go straight to listening after the introduction
            } else {
                voiceStarting = false;
                voiceAssistantHelp.textContent = t("voiceAssistantReadyHelp");
            }
        }, false);
        return;
    }
    voiceStarting = true;
    voiceAssistantHelp.textContent = t("voiceAssistantPreparing");
    speakAssistant(navigationActive ? t("assistantReady") : t("whereToGo"), () => startListeningNow(), false);
}

voiceAssistantButton.addEventListener("click", () => activateVoiceAssistant("button"));

// ---- Tap anywhere on the screen to talk (no button needed) ----
const TAP_IGNORE_SELECTOR = "button, a, select, input, textarea, label, summary, details, [role='radio'], [role='button'], .leaflet-control, .leaflet-popup, .leaflet-marker-icon";
let tapStart = null;

function isIgnoredTapTarget(target) {
    if (!(target instanceof Element)) return true;
    if (target.closest("[data-voice-overlay]")) return false; // the full-screen voice layer is the point
    return !!target.closest(TAP_IGNORE_SELECTOR);
}

function screenActivation() {
    const now = Date.now();
    if (now - lastScreenActivationAt < 600) return; // one tap raises several events
    lastScreenActivationAt = now;
    activateVoiceAssistant("screen");
}

document.addEventListener("pointerdown", event => {
    lastPointerDownAt = Date.now();
    tapStart = event.isPrimary ? { x: event.clientX, y: event.clientY, time: Date.now() } : null;
}, true);
document.addEventListener("pointercancel", () => { tapStart = null; }, true);
document.addEventListener("pointerup", event => {
    const start = tapStart;
    tapStart = null;
    if (!tapToTalkEnabled || !start || !event.isPrimary) return;
    if (Math.hypot(event.clientX - start.x, event.clientY - start.y) > 12) return; // a swipe or map drag
    if (Date.now() - start.time > 700) return;                                      // a long press
    if (isIgnoredTapTarget(event.target)) return;
    screenActivation();
}, true);
// Screen readers (TalkBack, VoiceOver) send a plain click with no pointer events.
document.addEventListener("click", event => {
    if (!tapToTalkEnabled || Date.now() - lastPointerDownAt < 1500) return;
    if (isIgnoredTapTarget(event.target)) return;
    screenActivation();
}, true);
// Keyboard: Space or Enter when nothing else is focused.
document.addEventListener("keydown", event => {
    if (!tapToTalkEnabled || event.repeat || (event.key !== " " && event.key !== "Enter")) return;
    if (!(event.target instanceof Element) || event.target.closest("button, a, select, input, textarea, summary, details")) return;
    event.preventDefault();
    screenActivation();
}, true);

// ---- Full-screen voice layer: on a phone nearly every part of the page is a button or a menu, so
// while voice mode is on, one invisible layer covers the screen and ANY tap talks to the assistant.
const tapToTalkToggle = document.getElementById("tapToTalkToggle");

const voiceModeOverlay = document.createElement("button");
voiceModeOverlay.type = "button";
voiceModeOverlay.id = "voiceModeOverlay";
voiceModeOverlay.setAttribute("data-voice-overlay", "");
voiceModeOverlay.style.cssText = "position:fixed;inset:0;z-index:9998;margin:0;padding:0;border:0;border-radius:0;background:transparent;opacity:1;cursor:pointer;touch-action:manipulation;-webkit-tap-highlight-color:transparent;display:none;";
voiceModeOverlay.innerHTML = '<span class="visually-hidden" data-i18n="tapToTalkLabel">Tap anywhere on the screen to talk</span>';

const voiceModeBar = document.createElement("div");
voiceModeBar.id = "voiceModeBar";
voiceModeBar.style.cssText = "position:fixed;left:0;right:0;bottom:0;z-index:9999;display:none;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:12px 16px calc(12px + env(safe-area-inset-bottom, 0px));background:#12313a;color:#ffffff;font:600 15px system-ui, sans-serif;";
voiceModeBar.innerHTML = '<span data-i18n="voiceModeHint">Voice mode is on. Tap anywhere on the screen to talk.</span>' +
    '<button type="button" id="voiceModeExit" data-i18n="voiceModeExit" style="padding:8px 14px;border-radius:8px;border:2px solid #ffffff;background:#ffffff;color:#12313a;font:700 14px system-ui, sans-serif;cursor:pointer;">Turn off voice mode</button>';

document.body.appendChild(voiceModeOverlay);
document.body.appendChild(voiceModeBar);

function setTapToTalk(enabled, announce = true) {
    tapToTalkEnabled = enabled;
    try { localStorage.setItem("accessKayseriTapToTalk", String(enabled)); } catch (_) { /* Optional preference. */ }
    if (tapToTalkToggle) tapToTalkToggle.checked = enabled;
    voiceModeOverlay.style.display = enabled ? "block" : "none";
    voiceModeBar.style.display = enabled ? "flex" : "none";
    document.body.style.paddingBottom = enabled ? "84px" : "";
    if (announce) speakAssistant(t(enabled ? "tapToTalkOn" : "tapToTalkOff"), null, false);
}

if (tapToTalkToggle) tapToTalkToggle.addEventListener("change", () => setTapToTalk(tapToTalkToggle.checked));
document.getElementById("voiceModeExit").addEventListener("click", () => setTapToTalk(false));
// Use the page language for the new labels right away.
voiceModeOverlay.querySelector("[data-i18n]").textContent = t("tapToTalkLabel");
voiceModeBar.querySelectorAll("[data-i18n]").forEach(element => { element.textContent = t(element.dataset.i18n); });
setTapToTalk(tapToTalkEnabled, false);

playTutorialButton.addEventListener("click", () => speakAssistant(tutorialSpeechText(), null, false));

languageSelect.addEventListener("change", event => {
    const wasListening = voiceListening;
    if (wasListening && voiceRecognition) {
        languageSwitchStoppingRecognition = true;
        voiceRecognition.stop();
    } else if (voiceStarting) {
        cancelCurrentSpeech();
        voiceStarting = false;
    }
    applyLanguage(event.currentTarget.value);
    if (!wasListening) speakAssistant(t("languageChanged"), null, false);
});

async function calculateRoute(options = {}) {
    const announceSelection = options.announce !== false;
    const destinationKey = destinationSelect.value;
    const startKey = startingPointSelect.value;
    if (!startKey) {
        statusElement.textContent = t("chooseStartingPointError");
        return false;
    }
    if (!destinationKey || !locations[destinationKey]) {
        statusElement.textContent = t("chooseDestinationError");
        return false;
    }
    if (!startKey || (startKey !== "currentLocation" && !locations[startKey])) {
        statusElement.textContent = t("chooseStartingPointError");
        return false;
    }
    if (startKey === destinationKey) {
        statusElement.textContent = t("locationConflict");
        return false;
    }

    // Keep the two selectors and route endpoints tied to their selected location records.
    const selectedOption = destinationSelect.selectedOptions[0];
    if (!selectedOption || selectedOption.value !== destinationKey) {
        statusElement.textContent = t("invalidDestination");
        return false;
    }

    if (!options.preserveCurrentRouteOnFailure) clearRoutePreview();
    const requestId = ++routeRequestId;
    const destination = locations[destinationKey];
    activeDestination = destination;
    let start;
    try {
        start = options.startCoords || (startKey === "currentLocation"
            ? await getCurrentLocation()
            : locations[startKey].coords);
    } catch (error) {
        if (requestId === routeRequestId) statusElement.textContent = error.message;
        return false;
    }
    if (requestId !== routeRequestId) return false;
    routeStartKey = startKey;
    routeStartCoords = [...start];
    routeMarkerStartKey = options.startCoords ? "currentLocation" : startKey;
    calculatedStartKey = null;
    if (startKey === "currentLocation" && !options.startCoords) {
        displayCurrentLocation(start);
    }
    syncStartingPointMarker(start, routeMarkerStartKey);
    const end = destination.coords;
    const startLonLat = [start[1], start[0]];
    const destinationLonLat = [end[1], end[0]];
    const url = `https://routing.openstreetmap.de/routed-foot/route/v1/driving/${startLonLat.join(",")};${destinationLonLat.join(",")}?overview=full&geometries=geojson&steps=true&alternatives=3`;

    console.info("[AccessKayseri] route request", {
        build: ACCESSKAYSERI_BUILD,
        selectedValue: destinationKey,
        requestId,
        selectedLabel: selectedOption.textContent.trim(),
        startKey,
        startLabel: getStartingPointLabel(startKey),
        destinationName: destination.name,
        destinationLatLon: [...end],
        destinationLonLat,
        startLatLon: [...start],
        startLonLat,
        url
    });

    statusElement.textContent = t("routeLoading");
    try {
        const response = await fetch(url);
        if (requestId !== routeRequestId) {
            console.info("[AccessKayseri] discarded stale route response", { requestId, destinationKey });
            return false;
        }
        console.info("[AccessKayseri] route HTTP response", {
            selectedValue: destinationKey,
            status: response.status,
            ok: response.ok
        });
        if (!response.ok) throw new Error(`Route service returned ${response.status}`);
        const data = await response.json();
        if (requestId !== routeRequestId) {
            console.info("[AccessKayseri] discarded stale route data", { requestId, destinationKey });
            return false;
        }
        const routes = data.routes || [];
        const snappedStart = data.waypoints?.[0]?.location;
        const snappedDestination = data.waypoints?.[1]?.location;
        console.info("[AccessKayseri] route result summary", {
            selectedValue: destinationKey,
            code: data.code,
            routeCount: routes.length,
            routeOptions: routes.map((candidate, index) => ({
                index,
                distanceMeters: candidate.distance,
                durationSeconds: candidate.duration,
                geometry: candidate.geometry?.coordinates
            })),
            waypointCount: data.waypoints?.length || 0
        });
        if (!routes.length || !snappedStart || !snappedDestination) {
            throw new Error(data.message || t("noRoute"));
        }

        const snappedStartDistance = snappedStart
            ? distanceInMeters([snappedStart[1], snappedStart[0]], start)
            : null;
        const snappedDistance = snappedDestination
            ? distanceInMeters([snappedDestination[1], snappedDestination[0]], end)
            : null;
        if (snappedStartDistance > 150 || snappedDistance > 150) {
            throw new Error(t("snappedTooFar"));
        }

        // Keep only complete alternatives connected to the same snapped
        // pedestrian start and destination.
        const validAlternatives = routes.map((candidate, index) => {
            const coordinates = candidate.geometry?.coordinates;
            if (!Array.isArray(coordinates) || coordinates.length < 2 || !Number.isFinite(candidate.distance)) return null;
            const routeStart = coordinates[0];
            const routeEnd = coordinates.at(-1);
            const startGapMeters = distanceInMeters(
                [routeStart[1], routeStart[0]],
                [snappedStart[1], snappedStart[0]]
            );
            const endGapMeters = distanceInMeters(
                [routeEnd[1], routeEnd[0]],
                [snappedDestination[1], snappedDestination[0]]
            );
            return { route: candidate, index, startGapMeters, endGapMeters };
        }).filter(candidate => candidate && candidate.startGapMeters <= 10 && candidate.endGapMeters <= 10);

        if (!validAlternatives.length) {
            throw new Error(t("disconnectedRoute"));
        }
        const assessedAlternatives = assessRouteAlternatives(validAlternatives.map(item => ({
            ...item,
            startKey,
            startLabel: options.startCoords ? t("currentLocationOption") : getStartingPointLabel(startKey),
            destinationKey,
            snappedDestination
        })));
        console.info("[AccessKayseri] accessible route assessments", assessedAlternatives.map(item => ({
            alternativeIndex: item.index,
            startKey: item.startKey,
            distanceMeters: item.route.distance,
            durationSeconds: item.route.duration,
            score: item.score,
            completeEvidenceCoveragePercent: item.dataCoveragePercent,
            scoredCategories: item.scoredCategories,
            reportedWarningIds: item.warnings.map(warning => warning.id),
            missingCategories: item.missingCategories,
            incompleteCategories: item.incompleteCategories,
            reliableRecommendation: item.recommendationReliable
        })));
        const everyRouteHasReliableEvidence = assessedAlternatives.every(item => item.recommendationReliable);
        const highestScoringRoute = assessedAlternatives.reduce((best, item) =>
            item.score > best.score ? item : best, assessedAlternatives[0]);
        // With incomplete accessibility evidence, retain the routing engine's
        // preferred route as the display default and make no accessibility
        // recommendation. A fully evidenced set is ranked by accessibility.
        const initialSelection = everyRouteHasReliableEvidence
            ? highestScoringRoute
            : assessedAlternatives.find(item => item.index === 0) || assessedAlternatives[0];
        availableRouteOptions = assessedAlternatives;
        const { route, index: selectedAlternativeIndex } = initialSelection;
        const routeStart = route.geometry.coordinates[0];
        const routeEnd = route.geometry.coordinates.at(-1);
        const routeEndpointDistance = distanceInMeters(
            [routeEnd[1], routeEnd[0]],
            [snappedDestination[1], snappedDestination[0]]
        );
        const routeStartDistance = distanceInMeters(
            [routeStart[1], routeStart[0]],
            [snappedStart[1], snappedStart[0]]
        );
        console.info("[AccessKayseri] selected pedestrian route", {
            startKey,
            startLabel: getStartingPointLabel(startKey),
            selectedValue: destinationKey,
            destinationName: destination.name,
            selectedAlternativeIndex,
            distanceMeters: route.distance,
            durationSeconds: route.duration,
            requestedStartLatLon: [...start],
            snappedStartLonLat: snappedStart,
            startSnapDistanceMeters: snappedStartDistance,
            routeStartLonLat: routeStart,
            requestedDestinationLatLon: [...end],
            snappedDestinationLonLat: snappedDestination,
            destinationSnapDistanceMeters: snappedDistance,
            routeEndLonLat: routeEnd,
            routeStartGapMeters: routeStartDistance,
            routeEndGapMeters: routeEndpointDistance
        });
        renderRouteComparison();
        selectRouteAlternative(selectedAlternativeIndex, announceSelection);
        calculatedStartKey = startKey;
        return true;
    } catch (error) {
        if (requestId !== routeRequestId) {
            console.info("[AccessKayseri] discarded stale route error", { requestId, destinationKey });
            return false;
        }
        console.error("[AccessKayseri] route calculation failed", {
            build: ACCESSKAYSERI_BUILD,
            requestId,
            destinationKey,
            destinationName: destination.name,
            destinationLatLon: [...end],
            url,
            error
        });
        statusElement.textContent = t("routeError");
        return false;
    }
}

document.getElementById("routeButton").addEventListener("click", calculateRoute);

startButton.addEventListener("click", async function() {
    if (!destinationSelect.value) {
        statusElement.textContent = t("chooseDestinationError");
        return;
    }
    if (!startingPointSelect.value) {
        statusElement.textContent = t("chooseStartingPointError");
        return;
    }
    if (startingPointSelect.value === destinationSelect.value) {
        statusElement.textContent = t("locationConflict");
        return;
    }
    if (navigationActive) return;

    startButton.disabled = true;
    // Planning a route from a project location is GPS independent. Starting
    // live navigation is separate: require a fresh GPS fix and verify that the
    // user is physically near a manually selected origin.
    speakInstruction(t("gettingLocation"));
    statusElement.textContent = t("gettingLocation");
    let currentStartCoords;
    try {
        currentStartCoords = await getCurrentLocation();
        displayCurrentLocation(currentStartCoords);
    } catch (error) {
        statusElement.textContent = error.message;
        speakInstruction(error.message);
        startButton.disabled = false;
        return;
    }
    if (startingPointSelect.value !== "currentLocation" &&
        distanceInMeters(currentStartCoords, locations[startingPointSelect.value].coords) > 150) {
        statusElement.textContent = t("manualStartNotHere");
        speakInstruction(t("manualStartNotHere"));
        startButton.disabled = false;
        return;
    }

    // A route preview from a project location uses its configured coordinates.
    // Once live navigation begins, use the verified current GPS fix as the
    // actual route origin so guidance does not begin from an arbitrary point.
    const placePromise = describeMyLocation(currentStartCoords, false); // runs while the route is calculated
    const calculated = await calculateRoute({ announce: false, startCoords: currentStartCoords });
    if (!calculated) {
        startButton.disabled = false;
        return;
    }
    renderExactLocationReadout(currentStartCoords, lastLocationAccuracy);
    const whereYouAre = await placePromise;
    const chosen = availableRouteOptions.find(option => option.index === selectedRouteIndex);
    const routeIntro = chosen
        ? t("routeSummaryStart", {
            destination: getDestinationLabel(destinationSelect.value),
            distance: spokenDistance(chosen.route.distance),
            time: Number.isFinite(chosen.route.duration)
                ? t("spokenTimeEstimate", { duration: formatSpokenRouteDuration(chosen.route.duration) })
                : ""
        })
        : "";
    const stepsSpeech = routeSteps.length
        ? [t("allStepsIntro"), ...routeSteps.map((step, i) => `${t("stepNumber", { n: i + 1 })} ${step}${straightSuffix(i)}`)].join(" ")
        : "";

    lastReliableGpsFix = null;
    lastMovementFix = null;
    walkHeading = null;
    announcedAccessibilityWarningIds.clear();
    currentStepIndex = 0;
    setNavigationActive(true);
    statusElement.textContent = t("navigationStarted");
    const gpsTrackingStarted = startLiveLocation();
    if (!gpsTrackingStarted) statusElement.textContent = t("manualGpsGuidance");
    const roughNote = Number.isFinite(lastLocationAccuracy) && lastLocationAccuracy > 50
        ? t("locationApproximate", { meters: Math.round(lastLocationAccuracy) }) + " "
        : "";
    const startMessage = [whereYouAre, roughNote.trim(), routeIntro, stepsSpeech].filter(Boolean).join(" ") + " " + (gpsTrackingStarted
        ? t("navigationStarted")
        : `${t("navigationStarted")} ${t("manualGpsGuidance")}`);
    speakInstruction(startMessage, () => showCurrentStep());
});

nextButton.addEventListener("click", function() {
    if (!navigationActive) return;
    if (currentStepIndex < routeSteps.length - 1) {
        currentStepIndex += 1;
        showCurrentStep();
    } else {
        finishNavigation();
    }
});

repeatButton.addEventListener("click", function() {
    if (navigationActive) speakInstruction(stepSpeechText(currentStepIndex) || routeSteps[currentStepIndex]);
});

stopButton.addEventListener("click", function() {
    cancelCurrentSpeech();
    stopLiveLocation();
    setNavigationActive(false);
    instructionElement.textContent = t("navigationStopped");
    progressElement.textContent = t("noActiveNavigation");
    statusElement.textContent = t("navigationStopped");
    speakInstruction(t("navigationStopped"));
});

applyLanguage(selectedLanguage);
if (!("speechSynthesis" in window)) statusElement.textContent = t("voiceGuidanceUnavailable");


// Cross-browser friend-safe tap-anywhere voice handler (v17)
(function initFriendSafeTapVoice() {
    if (window.__accessKayseriFriendTapV17) return;
    window.__accessKayseriFriendTapV17 = true;

    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    let lastTriggerTs = 0;
    let downPt = null;
    let activeRec = null;
    let listening = false;

    function isInteractive(el) {
        if (!el || !(el instanceof Element)) return false;
        return Boolean(el.closest(
            "button, a, input, select, textarea, label, [role='button'], " +
            ".leaflet-control, .leaflet-marker-icon, .leaflet-popup, .leaflet-pane"
        ));
    }

    function showBannerMessage(text) {
        const mapEl = document.getElementById("map");
        if (!mapEl) return;
        if (getComputedStyle(mapEl).position === "static") mapEl.style.position = "relative";
        let banner = document.getElementById("friendTapBanner");
        if (!banner) {
            banner = document.createElement("div");
            banner.id = "friendTapBanner";
            banner.style.cssText = [
                "position:absolute",
                "bottom:14px",
                "left:12px",
                "right:12px",
                "z-index:750",
                "background:rgba(15,23,42,0.92)",
                "color:#f8fafc",
                "border:1px solid rgba(56,189,248,0.5)",
                "border-radius:10px",
                "padding:9px 12px",
                "font-size:13px",
                "font-weight:600",
                "pointer-events:none",
                "box-shadow:0 4px 16px rgba(0,0,0,0.3)"
            ].join(";");
            mapEl.appendChild(banner);
        }
        banner.textContent = text;
    }

    function triggerOnceVoice() {
        const now = Date.now();
        if (now - lastTriggerTs < 500) return;
        lastTriggerTs = now;

        if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
            showBannerMessage("Mic requires HTTPS (open via https:// link, not file:// or http://).");
            return;
        }

        if (!SpeechRec) {
            showBannerMessage("Voice input isn't supported in this browser (common on iOS/some webviews). Use the buttons or Chrome/Edge.");
            return;
        }

        if (listening && activeRec) {
            try { activeRec.stop(); } catch (_) {}
            return;
        }

        const rec = new SpeechRec();
        activeRec = rec;
        listening = true;
        const langSel = document.getElementById("languageSelect") || document.getElementById("langSelect");
        const lang = (langSel && langSel.value) || navigator.language || "en-US";
        rec.lang = lang.toLowerCase().startsWith("tr") ? "tr-TR" : "en-US";
        rec.continuous = false;
        rec.interimResults = false;
        rec.maxAlternatives = 1;

        showBannerMessage("Listening... speak one command (stops automatically).");

        let handled = false;
        rec.onresult = (ev) => {
            handled = true;
            const transcript = (ev && ev.results && ev.results[0] && ev.results[0][0] && ev.results[0][0].transcript) || "";
            showBannerMessage(transcript ? `Heard: "${transcript}"` : "No speech detected.");
            if (typeof window.startAccessKayseriVoiceCommand === "function" && transcript) {
                try {
                    const low = transcript.toLowerCase();
                    const destSelect = document.getElementById("destSelect") || document.getElementById("destinationSelect");
                    if (destSelect) {
                        if (low.includes("cumhuriyet") || low.includes("meydan")) destSelect.value = "cumhuriyet";
                        else if (low.includes("sumer") || low.includes("sümer") || low.includes("agu") || low.includes("kampüs")) destSelect.value = "agu_sumer";
                        else if (low.includes("park")) destSelect.value = "kayseri_park";
                        else if (low.includes("train") || low.includes("station") || low.includes("gar")) destSelect.value = "train_station";
                        destSelect.dispatchEvent(new Event("change", { bubbles: true }));
                    }
                    if (typeof calculateRoute === "function") calculateRoute();
                } catch (_) {}
            }
        };
        rec.onerror = (ev) => {
            const err = (ev && ev.error) || "unknown";
            if (err === "not-allowed" || err === "service-not-allowed") {
                showBannerMessage("Microphone blocked. Allow mic permission in browser site settings.");
            } else {
                showBannerMessage(`Mic issue: ${err}. Tap again to retry.`);
            }
        };
        rec.onend = () => {
            listening = false;
            activeRec = null;
            if (!handled) {
                showBannerMessage("Mic stopped. Tap anywhere to speak one command.");
            }
        };
        try {
            rec.start();
        } catch (_) {
            listening = false;
            activeRec = null;
            showBannerMessage("Could not start mic. Tap again.");
        }
    }

    function recordDown(x, y, target) {
        if (isInteractive(target)) {
            downPt = null;
            return;
        }
        downPt = { x, y, t: Date.now() };
    }

    function checkUp(x, y, target) {
        if (!downPt || isInteractive(target)) {
            downPt = null;
            return;
        }
        const dx = Math.abs(x - downPt.x);
        const dy = Math.abs(y - downPt.y);
        const dt = Date.now() - downPt.t;
        downPt = null;
        if (dx < 18 && dy < 18 && dt < 700) {
            triggerOnceVoice();
        }
    }

    document.addEventListener("touchstart", (e) => {
        const t = e.touches && e.touches[0];
        if (t) recordDown(t.clientX, t.clientY, e.target);
    }, { passive: true });

    document.addEventListener("touchend", (e) => {
        const t = e.changedTouches && e.changedTouches[0];
        if (t) checkUp(t.clientX, t.clientY, e.target);
    }, { passive: true });

    document.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "touch") return;
        recordDown(e.clientX, e.clientY, e.target);
    }, { passive: true });

    document.addEventListener("pointerup", (e) => {
        if (e.pointerType === "touch") return;
        checkUp(e.clientX, e.clientY, e.target);
    }, { passive: true });
})();
