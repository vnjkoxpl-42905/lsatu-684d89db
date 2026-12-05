/* The packet quiz and the local LSAT Lab question bank supply these records. Keyword lists follow the
   Keyword Extraction Quiz answer key word for word (2026-12-02); stem 14 follows its walkthrough.
   "general principle" is one keyword in stems 1 and 6, as the walkthrough key and Keyword List define it
   (Joshua, 2026-12-03); the quiz key had split it in two. Likewise "purports to explain" (stem 10) and
   "sufficiency of the evidence" (stem 11), as the walkthrough's word tables define them (Joshua, 2026-12-03). */
const DRILL = {
  "items": [
    {
      "number": 1,
      "prompt": "It is used to illustrate the general principle that the argument presupposes.",
      "keywords": [
        "illustrate",
        "general principle",
        "presupposes"
      ],
      "translation": "The statement is an example of a broad rule, and the argument requires that rule to be true in order to work.",
      "requirements": [
        "The quoted statement gives a particular case.",
        "That case illustrates a general rule.",
        "The argument depends on that rule."
      ],
      "example": null,
      "bank": {
        "qid": "PT104-S1-Q17",
        "featured": "E",
        "credited": "B",
        "target": "a society is stable only if its laws tend to increase the happiness of its citizens",
        "stimulus": "The stable functioning of a society depends upon the relatively long-term stability of the goals of its citizens. This is clear from the fact that unless the majority of individuals have a predictable and enduring set of aspirations, it will be impossible for a legislature to craft laws that will augment the satisfaction of the citizenry, and it should be obvious that a society is stable only if its laws tend to increase the happiness of its citizens.",
        "prompt": "The claim that a society is stable only if its laws tend to increase the happiness of its citizens plays which one of the following roles in the argument?",
        "choices": {
          "A": "It is the conclusion of the argument.",
          "B": "It helps to support the conclusion of the argument.",
          "C": "It is a claim that must be refuted if the conclusion is to be established.",
          "D": "It is a consequence of the argument.",
          "E": "It is used to illustrate the general principle that the argument presupposes."
        },
        "featuredWhy": "The passage gives a general condition for social stability. It gives no particular case that illustrates a broader rule.",
        "creditedWhy": "The claim links social stability to laws that make citizens happier. The preceding clause says those laws require citizens to have stable goals. Together, those claims support the opening conclusion."
      },
      "variant": null,
      "repeat": null
    },
    {
      "number": 2,
      "prompt": "It is an illustration of a premise that is used to support the argument's conclusion.",
      "keywords": [
        "illustration",
        "premise",
        "support",
        "conclusion"
      ],
      "translation": "The statement gives an example of a claim that supports the conclusion.",
      "requirements": [
        "The stimulus must contain a premise.",
        "The quoted statement must be an example of that premise.",
        "The premise must support the conclusion."
      ],
      "example": {
        "stimulus": "John has been smoking two packs a day since he was sixteen, last week he was diagnosed with lung cancer. Smoking is a direct cause of lung cancer. We must avoid cigarettes at all costs if we want to stay healthy.",
        "underline": "John has been smoking two packs a day since he was sixteen, last week he was diagnosed with lung cancer.",
        "explanation": "What is the premise here? Smoking causes lung cancer. What is the conclusion? Don't smoke. John's case is an illustration of the causal relationship between smoking and lung cancer. Requirement satisfied."
      },
      "bank": {
        "qid": "PT127-S1-Q16",
        "featured": "A",
        "credited": "E",
        "target": "The obligation to express gratitude cannot be fulfilled anonymously.",
        "stimulus": "Psychologist: The obligation to express gratitude cannot be fulfilled anonymously. However much society may have changed over the centuries, human psychology is still driven primarily by personal interaction. Thus, the important social function of positively reinforcing those behaviors that have beneficial consequences for others can be served only if the benefactor knows the source of the gratitude.",
        "prompt": "Which one of the following most accurately describes the role played in the psychologist's argument by the claim that the obligation to express gratitude cannot be fulfilled anonymously?",
        "choices": {
          "A": "It is an illustration of a premise that is used to support the argument’s conclusion.",
          "B": "It is used to counter a consideration that might be taken to undermine the argument’s conclusion.",
          "C": "It is used to support indirectly a claim that the argument in turn uses to support directly the conclusion.",
          "D": "It is used to identify the social benefit with which the argument is concerned.",
          "E": "It is the conclusion that the argument is intended to support."
        },
        "featuredWhy": "The opening claim is what the psychologist tries to prove. It gives no example of a supporting premise.",
        "creditedWhy": "The psychologist uses the importance of personal interaction and positive reinforcement to support the opening claim about anonymous gratitude."
      },
      "variant": null,
      "repeat": null
    },
    {
      "number": 3,
      "prompt": "It is used to counter a consideration that might be taken to undermine the argument's conclusion.",
      "keywords": [
        "counter",
        "consideration",
        "undermine",
        "conclusion"
      ],
      "translation": "The statement pushes back against something that might seem to weaken the conclusion.",
      "requirements": [
        "Find a consideration that could seem to weaken the conclusion.",
        "Check whether the marked statement pushes back against that consideration."
      ],
      "example": {
        "stimulus": "College graduates make more money than they would if they didn't go to college, even if they are paying off student loans plus interest. So going to college is a great way to make more money and enjoy a better life.",
        "underline": "College graduates make more money than they would if they didn't go to college, even if they are paying off student loans plus interest.",
        "explanation": "Loan debt might make college seem like a poor way to earn more. The marked statement pushes back by saying graduates earn more even if they have loans to pay off."
      },
      "bank": {
        "qid": "PT127-S1-Q16",
        "featured": "B",
        "credited": "E",
        "target": "The obligation to express gratitude cannot be fulfilled anonymously.",
        "stimulus": "Psychologist: The obligation to express gratitude cannot be fulfilled anonymously. However much society may have changed over the centuries, human psychology is still driven primarily by personal interaction. Thus, the important social function of positively reinforcing those behaviors that have beneficial consequences for others can be served only if the benefactor knows the source of the gratitude.",
        "prompt": "Which one of the following most accurately describes the role played in the psychologist's argument by the claim that the obligation to express gratitude cannot be fulfilled anonymously?",
        "choices": {
          "A": "It is an illustration of a premise that is used to support the argument’s conclusion.",
          "B": "It is used to counter a consideration that might be taken to undermine the argument’s conclusion.",
          "C": "It is used to support indirectly a claim that the argument in turn uses to support directly the conclusion.",
          "D": "It is used to identify the social benefit with which the argument is concerned.",
          "E": "It is the conclusion that the argument is intended to support."
        },
        "featuredWhy": "The opening claim is what the psychologist defends. The phrase “However much society may have changed” is where the argument acknowledges a potential objection.",
        "creditedWhy": "The discussion of personal interaction and positive reinforcement gives reasons for the opening claim. That makes the opening claim the conclusion."
      },
      "variant": null,
      "repeat": 2
    },
    {
      "number": 4,
      "prompt": "It makes an observation that, according to the argument, is insufficient to justify the claim that the argument concludes is false.",
      "keywords": [
        "observation",
        "insufficient",
        "justify",
        "claim",
        "false"
      ],
      "translation": "The statement points out a fact that the author says is too weak to prove a claim the author rejects.",
      "requirements": [
        "There must be an opposing claim in the stimulus.",
        "The marked statement describes an observation someone could offer as support for that claim.",
        "The author must say that observation is not enough.",
        "The author must conclude the opposing claim is false."
      ],
      "example": {
        "stimulus": "John: Celebrities have the biggest smiles in front of the camera, so they must be the happiest people alive.\nDavid: That is not true. Many celebrities suffer from depression and substance abuse. Smiling in front of the camera doesn't mean a thing, they could simply be putting on a show for the audience.",
        "underline": "Celebrities have the biggest smiles in front of the camera",
        "explanation": "Does the underlined statement fit the requirement for this answer choice? Yes, David is arguing that John's claim is false. David also suggests that the observation John makes in support of his claim is insufficient to justify his claim."
      },
      "bank": {
        "qid": "PT133-S2-Q23",
        "featured": "B",
        "credited": "B",
        "target": "we do consider people especially virtuous if they successfully resist a desire to do what is wrong",
        "stimulus": "Ethicist: It would be a mistake to say that just because someone is not inclined to do otherwise, she or he does not deserve to be praised for doing what is right, for although we do consider people especially virtuous if they successfully resist a desire to do what is wrong, they are certainly no less virtuous if they have succeeded in extinguishing all such desires.",
        "prompt": "The assertion that people are considered especially virtuous if they successfully resist a desire to do what is wrong plays which one of the following roles in the ethicist's argument?",
        "choices": {
          "A": "It is a claim for which the argument attempts to provide justification.",
          "B": "It makes an observation that, according to the argument, is insufficient to justify the claim that the argument concludes is false.",
          "C": "It is a claim, acceptance of which, the argument contends, is a primary obstacle to some people's having an adequate conception of virtue.",
          "D": "It is, according to the argument, a commonly held opinion that is nevertheless false.",
          "E": "It reports an observation that, according to the argument, serves as evidence for the truth of its conclusion."
        },
        "featuredWhy": "The ethicist grants that we praise people who resist wrongful desires. That observation gives us too little reason to deny praise to people who have eliminated those desires.",
        "creditedWhy": "The author accepts the observation while rejecting the claim it might be used to support. That is exactly the relationship B describes."
      },
      "variant": null,
      "repeat": null
    },
    {
      "number": 5,
      "prompt": "It describes a phenomenon for which the argument's conclusion is offered as an explanation.",
      "keywords": [
        "describes",
        "phenomenon",
        "conclusion",
        "explanation"
      ],
      "translation": "The statement describes something that happened. The main conclusion offers a reason why it happened.",
      "requirements": [
        "There must be a phenomenon or result described in the stimulus.",
        "The conclusion must offer an explanation for that result.",
        "Check that the marked statement describes the result being explained."
      ],
      "example": {
        "stimulus": "Smoking is a leading cause of lung cancer, John has lung cancer, therefore he must surely have been a heavy smoker.",
        "underline": "John has lung cancer",
        "explanation": "John having lung cancer is the phenomenon, the author subsequently concludes that it must be smoking which caused his lung cancer. The cause-effect relationship goes like this: smoking causes lung cancer, and the cause/explanation is in fact the conclusion in this example."
      },
      "bank": {
        "qid": "PT110-S3-Q14",
        "featured": "A",
        "credited": "B",
        "target": "they tend not to reelect inactive politicians",
        "stimulus": "People’s political behavior frequently does not match their rhetoric. Although many complain about government intervention in their lives, they tend not to reelect inactive politicians. But a politician’s activity consists largely in the passage of laws whose enforcement affects voters’ lives. Thus, voters often reelect politicians whose behavior they resent.",
        "prompt": "Which one of the following most accurately describes the role played in the argument by the claim that people tend not to reelect inactive politicians?",
        "choices": {
          "A": "It describes a phenomenon for which the argument’s conclusion is offered as an explanation.",
          "B": "It is a premise offered in support of the conclusion that voters often reelect politicians whose behavior they resent.",
          "C": "It is offered as an example of how a politician’s activity consists largely in the passage of laws whose enforcement interferes with voters’ lives.",
          "D": "It is a generalization based on the claim that people complain about government intervention in their lives.",
          "E": "It is cited as evidence that people’s behavior never matches their political beliefs."
        },
        "featuredWhy": "The conclusion never explains why voters tend to reject inactive politicians. The author starts from that voting pattern and reasons from it.",
        "creditedWhy": "Voters reelect active politicians, whose laws affect their lives. That helps establish that voters reelect politicians whose intervention they resent."
      },
      "variant": null,
      "repeat": null
    },
    {
      "number": 6,
      "prompt": "It is a general principle whose validity the argument questions.",
      "keywords": [
        "general principle",
        "validity",
        "questions"
      ],
      "translation": "The statement is a broad rule, and the argument is challenging whether that rule is true.",
      "requirements": [
        "The quoted statement must be a general principle that applies across multiple cases.",
        "The author must challenge or attack the validity of that principle."
      ],
      "example": {
        "stimulus": "It has been said that the best way to approach any situation is to be yourself. But this cannot be true. What if you are a selfish, egotistical or horrible person? Surely we must strive to better ourselves and be the best we can be?",
        "underline": "the best way to approach any situation is to be yourself.",
        "explanation": "The quoted statement \"the best way to approach any situation is to be yourself\" is a general principle. The author goes on to challenge that principle by raising a hypothetical case (a selfish or horrible person) where the principle would lead to a bad outcome."
      },
      "bank": {
        "qid": "PT147-S1-Q22",
        "featured": "D",
        "credited": "E",
        "target": "willingness to pay is not proportional to need",
        "stimulus": "Consumer advocate: Economists reason that price gouging\u2014increasing the price of goods when no alternative seller is available\u2014is efficient because it allocates goods to people whose willingness to pay more shows that they really need those goods. But willingness to pay is not proportional to need. In the real world, some people simply cannot pay as much as others. As a result, a price increase will allocate goods to the people with the most money, not to those with the most need.",
        "prompt": "Which one of the following most accurately describes the role played in the consumer advocate's argument by the claim that willingness to pay is not proportional to need?",
        "choices": {
          "A": "It disputes one explanation in order to make way for an alternative explanation.",
          "B": "It is the overall conclusion of the argument.",
          "C": "It is a component of reasoning disputed in the argument.",
          "D": "It is a general principle whose validity the argument questions.",
          "E": "It denies a claim that the argument takes to be assumed in the reasoning that it rejects."
        },
        "featuredWhy": "The advocate accepts the claim that willingness to pay is not proportional to need and gives a reason for it. The argument questions the economists’ assumption.",
        "creditedWhy": "The economists take willingness to pay as evidence of need. The advocate denies that connection and points to differences in what people can afford."
      },
      "variant": null,
      "repeat": null
    },
    {
      "number": 7,
      "prompt": "It denies a claim that the argument takes to be assumed in the reasoning it rejects.",
      "keywords": [
        "denies",
        "assumed",
        "reasoning",
        "rejects"
      ],
      "translation": "The statement says that an assumption behind the reasoning the author rejects is false.",
      "requirements": [
        "There must be another person's reasoning in the stimulus.",
        "That reasoning must rely on an unstated assumption.",
        "The quoted statement must deny that assumption."
      ],
      "example": {
        "stimulus": "John: I've studied so hard for the finals, I'm definitely going to ace the exam!\nDavid: Studying hard doesn't guarantee you will do well. The exams are graded on a curve, and everyone else has studied just as hard.",
        "underline": "Studying hard doesn't guarantee you will do well.",
        "explanation": "John's reasoning assumes that studying hard is enough to ace the exam. David is not denying that John studied hard, and David is not denying that John might do well. David is denying the unstated assumption that hard study alone is sufficient. He does so by pointing to the curve and the fact that everyone else worked just as hard."
      },
      "bank": {
        "qid": "PT147-S1-Q22",
        "featured": "E",
        "credited": "E",
        "target": "willingness to pay is not proportional to need",
        "stimulus": "Consumer advocate: Economists reason that price gouging\u2014increasing the price of goods when no alternative seller is available\u2014is efficient because it allocates goods to people whose willingness to pay more shows that they really need those goods. But willingness to pay is not proportional to need. In the real world, some people simply cannot pay as much as others. As a result, a price increase will allocate goods to the people with the most money, not to those with the most need.",
        "prompt": "Which one of the following most accurately describes the role played in the consumer advocate's argument by the claim that willingness to pay is not proportional to need?",
        "choices": {
          "A": "It disputes one explanation in order to make way for an alternative explanation.",
          "B": "It is the overall conclusion of the argument.",
          "C": "It is a component of reasoning disputed in the argument.",
          "D": "It is a general principle whose validity the argument questions.",
          "E": "It denies a claim that the argument takes to be assumed in the reasoning that it rejects."
        },
        "featuredWhy": "The economists infer need from willingness to pay. The advocate explicitly denies the assumed connection between the two.",
        "creditedWhy": "The target claim denies an assumption behind the economists’ reasoning. The passage identifies their reasoning before rejecting it."
      },
      "variant": "The bank wording adds “that” before “it rejects.”",
      "repeat": 6
    },
    {
      "number": 8,
      "prompt": "It is a claim for which no justification is provided but that is required to establish the argument's main conclusion.",
      "keywords": [
        "justification",
        "required",
        "establish",
        "conclusion"
      ],
      "translation": "The argument needs this claim to establish its main conclusion and gives no reason to believe the claim itself.",
      "requirements": [
        "The statement must be part of the reasoning used to reach the main conclusion.",
        "No other statement in the stimulus supports the statement.",
        "The argument needs the statement to establish its main conclusion."
      ],
      "example": {
        "stimulus": "I found an Olympic gold medal in the swim team locker room. It must have originally belonged to John. John is always losing things and he participated in the Olympics.",
        "underline": "he participated in the Olympics.",
        "explanation": "The argument needs John to have competed in the Olympics to explain how he could have earned the medal. It gives no evidence that he competed."
      },
      "bank": {
        "qid": "PT137-S2-Q20",
        "featured": "A",
        "credited": "C",
        "target": "there could have been microbial life on Mars prior to there being such life on Earth",
        "stimulus": "Astronomer: Earth was bombarded repeatedly by comets and asteroids early in its history. This bombardment probably sterilized the surface and prevented life from originating during this early period in Earth's geological history. Meanwhile, Mars escaped severe bombardment, and so there could have been microbial life on Mars prior to there being such life on Earth. Because many meteorites originating from Mars have landed on Earth, life on Earth may have started when living microbes were carried here from Mars on a meteorite.",
        "prompt": "Which one of the following most accurately describes the role played in the astronomer's argument by the statement that there could have been microbial life on Mars prior to there being such life on Earth?",
        "choices": {
          "A": "It is a claim for which no justification is provided but that is required in order to establish the argument's main conclusion.",
          "B": "It is a claim for which no justification is provided and that, if true, ensures the truth of the argument's main conclusion.",
          "C": "It is a claim for which some justification is provided and that is required in order to establish the argument's main conclusion.",
          "D": "It is a claim for which justification is provided and that, if true, establishes the truth of the argument's main conclusion.",
          "E": "It is a claim that provides some support for the argument's conclusion but that neither ensures the truth of that conclusion nor is required in order to establish that conclusion."
        },
        "featuredWhy": "The claim does have support. The astronomer contrasts the severe bombardment of early Earth with Mars escaping it.",
        "creditedWhy": "The argument gives some reason to think life could have arisen earlier on Mars, and it requires that possibility for its proposed account of life arriving on Earth."
      },
      "variant": "The bank wording adds “in order” before “to establish.”",
      "repeat": null
    },
    {
      "number": 9,
      "prompt": "It is a claim for which justification is provided and that, if true, establishes the truth of the argument's main conclusion.",
      "keywords": [
        "justification",
        "establishes",
        "main",
        "conclusion"
      ],
      "translation": "The author gives a reason to believe this claim. If the claim is true, the main conclusion follows.",
      "requirements": [
        "The statement must be supported by another statement (a premise).",
        "The statement must itself support the main conclusion.",
        "If the statement is true, it establishes the main conclusion."
      ],
      "example": {
        "stimulus": "All practicing lawyers must have passed the bar. John is a partner at a prestigious law firm and therefore he is a practicing lawyer, so he must have passed the bar.",
        "underline": "he is a practicing lawyer",
        "explanation": "John being a practicing lawyer is supported by the fact that he is a partner at a law firm. This satisfies the intermediate conclusion requirement. Does John being a practicing lawyer establish the fact that he has passed the bar? Yes, it is mentioned in the first statement/premise that all practicing lawyers must have passed the bar."
      },
      "bank": {
        "qid": "PT137-S2-Q20",
        "featured": "D",
        "credited": "C",
        "target": "there could have been microbial life on Mars prior to there being such life on Earth",
        "stimulus": "Astronomer: Earth was bombarded repeatedly by comets and asteroids early in its history. This bombardment probably sterilized the surface and prevented life from originating during this early period in Earth's geological history. Meanwhile, Mars escaped severe bombardment, and so there could have been microbial life on Mars prior to there being such life on Earth. Because many meteorites originating from Mars have landed on Earth, life on Earth may have started when living microbes were carried here from Mars on a meteorite.",
        "prompt": "Which one of the following most accurately describes the role played in the astronomer's argument by the statement that there could have been microbial life on Mars prior to there being such life on Earth?",
        "choices": {
          "A": "It is a claim for which no justification is provided but that is required in order to establish the argument's main conclusion.",
          "B": "It is a claim for which no justification is provided and that, if true, ensures the truth of the argument's main conclusion.",
          "C": "It is a claim for which some justification is provided and that is required in order to establish the argument's main conclusion.",
          "D": "It is a claim for which justification is provided and that, if true, establishes the truth of the argument's main conclusion.",
          "E": "It is a claim that provides some support for the argument's conclusion but that neither ensures the truth of that conclusion nor is required in order to establish that conclusion."
        },
        "featuredWhy": "Earlier life on Mars alone cannot establish that life reached Earth. The astronomer also relies on the fact that meteorites from Mars landed on Earth.",
        "creditedWhy": "The possibility of earlier life on Mars has support and is required for the proposed origin story. The conclusion itself stays tentative."
      },
      "variant": null,
      "repeat": 8
    },
    {
      "number": 10,
      "prompt": "It is what the author's argument purports to explain.",
      "keywords": [
        "author's",
        "argument",
        "purports to explain"
      ],
      "translation": "The statement describes what the author’s own argument sets out to explain.",
      "requirements": [
        "Find the fact or result the marked statement describes.",
        "Check whether the argument tries to explain that fact or result."
      ],
      "example": {
        "stimulus": "Smoking is a leading cause of lung cancer, John has lung cancer, therefore he must surely have been a heavy smoker.",
        "underline": "John has lung cancer",
        "explanation": "John having lung cancer is what the author's argument purports to explain. The conclusion (he must have been a heavy smoker) is the proposed cause."
      },
      "bank": {
        "qid": "PT131-S2-Q7",
        "featured": "C",
        "credited": "E",
        "target": "attending a live musical performance is a richer experience than is listening to recorded music",
        "stimulus": "Columnist: It has been noted that attending a live musical performance is a richer experience than is listening to recorded music. Some say that this is merely because we do not see the performers when we listen to recorded music. However, there must be some other reason, for there is relatively little difference between listening to someone read a story over the radio and listening to someone in the same room read a story.",
        "prompt": "Which one of the following most accurately expresses the role played in the argument by the observation that attending a live musical performance is a richer experience than is listening to recorded music?",
        "choices": {
          "A": "It is what the columnist's argument purports to show.",
          "B": "It is the reason given for the claim that the columnist's argument is attempting to undermine.",
          "C": "It is what the columnist's argument purports to explain.",
          "D": "It is what the columnist's argument purports to refute.",
          "E": "It is what the position that the columnist tries to undermine is purported to explain."
        },
        "featuredWhy": "The columnist challenges the explanation that seeing performers accounts for all the difference. The columnist leaves the alternative reason unspecified.",
        "creditedWhy": "The greater richness of live music is the fact the competing explanation tries to account for. The columnist challenges that explanation."
      },
      "variant": "The bank says “columnist’s” where the worksheet says “author’s.”",
      "repeat": null
    },
    {
      "number": 11,
      "prompt": "It is a hypothesis that the argument attempts to undermine by calling into question the sufficiency of the evidence.",
      "keywords": [
        "hypothesis",
        "undermine",
        "sufficiency of the evidence"
      ],
      "translation": "The statement gives a possible explanation. The author challenges it by questioning whether the evidence is enough.",
      "requirements": [
        "There must be a hypothesis, a proposed claim or explanation, in the stimulus.",
        "The argument must challenge that hypothesis.",
        "The challenge must be that the available evidence is insufficient, not that the hypothesis is directly contradicted."
      ],
      "example": {
        "stimulus": "Darwin hypothesized that species change over time, adapting to their environments. Critics counter that we have not yet gathered enough fossil evidence across enough time periods to support such a sweeping claim about adaptation across all species.",
        "underline": "species change over time, adapting to their environments.",
        "explanation": "Darwin's claim that species adapt over time is the hypothesis. The critics attempt to undermine it. They do so by calling the sufficiency of the fossil evidence into question, not by directly contradicting the hypothesis with a counterexample."
      },
      "bank": {
        "qid": "PT150-S2-Q23",
        "featured": "C",
        "credited": "C",
        "target": "it could only have been a scavenger, not a hunter",
        "stimulus": "It has been argued that the immense size of Tyrannosaurus rex would have made it so slow that it could only have been a scavenger, not a hunter, since it would not have been able to chase down its prey. This, however, is an overly hasty inference. T. rex's prey, if it was even larger than T. rex, would probably have been slower than T. rex.",
        "prompt": "The claim that T. rex could only have been a scavenger, not a hunter, plays which one of the following roles in the argument?",
        "choices": {
          "A": "It is a hypothesis that is claimed in the argument to be logically inconsistent with the conclusion advanced by the argument.",
          "B": "It is a hypothesis that the argument contends is probably false.",
          "C": "It is a hypothesis that the argument attempts to undermine by calling into question the sufficiency of the evidence.",
          "D": "It is offered as evidence in support of a hypothesis that the argument concludes to be false.",
          "E": "It is offered as evidence that is necessary for drawing the conclusion advanced by the argument."
        },
        "featuredWhy": "The author questions whether slowness is enough evidence for the scavenger-only hypothesis. Potential prey could have been even slower.",
        "creditedWhy": "The argument shows why the evidence falls short and leaves open whether T. rex actually hunted."
      },
      "variant": null,
      "repeat": null
    },
    {
      "number": 12,
      "prompt": "It is the conclusion of the argument as a whole but is not the only explicitly stated conclusion of the argument.",
      "keywords": [
        "conclusion",
        "whole",
        "explicitly",
        "stated"
      ],
      "translation": "This is the main conclusion. The author also states at least one other conclusion outright.",
      "requirements": [
        "The quoted statement must be the main conclusion of the argument.",
        "The author must explicitly state another conclusion."
      ],
      "example": {
        "stimulus": "All practicing lawyers must have passed the bar. John is a partner at a prestigious law firm and therefore he is a practicing lawyer, so he must have passed the bar.",
        "underline": "he must have passed the bar.",
        "explanation": "The argument states two conclusions outright: John is a practicing lawyer, and he passed the bar. Passing the bar is the main conclusion. The choice only asks whether the argument states another conclusion."
      },
      "bank": {
        "qid": "PT144-S3-Q17",
        "featured": "B",
        "credited": "D",
        "target": "as water vapor in larger clouds condenses, heavier downpours are more likely to result",
        "stimulus": "Meteorologist: Heavy downpours are likely to become more frequent if Earth's atmosphere becomes significantly warmer. A warm atmosphere heats the oceans, leading to faster evaporation, and the resulting water vapor forms rain clouds more quickly. A warmer atmosphere also holds more moisture, resulting in larger clouds. In general, as water vapor in larger clouds condenses, heavier downpours are more likely to result.",
        "prompt": "Which one of the following most accurately describes the role played in the meteorologist's argument by the claim that, in general, as water vapor in larger clouds condenses, heavier downpours are more likely to result?",
        "choices": {
          "A": "It is the only conclusion in the argument.",
          "B": "It is the conclusion of the argument as a whole but is not the only explicitly stated conclusion in the argument.",
          "C": "It is a statement that the argument is intended to support but is not the conclusion of the argument as a whole.",
          "D": "It is used to support the only conclusion in the argument.",
          "E": "It provides a causal explanation of the phenomenon described by the conclusion of the argument as a whole, but it is not intended to provide support for that conclusion."
        },
        "featuredWhy": "The passage’s forecast about more frequent heavy downpours is the main conclusion. The marked claim is a rule used to reach it.",
        "creditedWhy": "The final sentence connects larger clouds to heavier rain. It supports the forecast, the argument’s only conclusion."
      },
      "variant": "The bank says “in the argument” where the worksheet says “of the argument.”",
      "repeat": null
    },
    {
      "number": 13,
      "prompt": "It is a statement that the argument is intended to support but is not the conclusion of the argument as a whole.",
      "keywords": [
        "intended",
        "support",
        "conclusion",
        "whole"
      ],
      "translation": "The argument tries to show that this statement is true, but its main conclusion is something else.",
      "requirements": [
        "The argument must give a reason to believe the statement.",
        "The statement must not be the main conclusion."
      ],
      "example": {
        "stimulus": "All practicing lawyers must have passed the bar. John is a partner at a prestigious law firm and therefore he is a practicing lawyer, so he must have passed the bar.",
        "underline": "he is a practicing lawyer",
        "explanation": "Being a partner at a law firm is the reason given for believing that John is a practicing lawyer. The main conclusion is that John passed the bar."
      },
      "bank": {
        "qid": "PT144-S3-Q17",
        "featured": "C",
        "credited": "D",
        "target": "as water vapor in larger clouds condenses, heavier downpours are more likely to result",
        "stimulus": "Meteorologist: Heavy downpours are likely to become more frequent if Earth's atmosphere becomes significantly warmer. A warm atmosphere heats the oceans, leading to faster evaporation, and the resulting water vapor forms rain clouds more quickly. A warmer atmosphere also holds more moisture, resulting in larger clouds. In general, as water vapor in larger clouds condenses, heavier downpours are more likely to result.",
        "prompt": "Which one of the following most accurately describes the role played in the meteorologist's argument by the claim that, in general, as water vapor in larger clouds condenses, heavier downpours are more likely to result?",
        "choices": {
          "A": "It is the only conclusion in the argument.",
          "B": "It is the conclusion of the argument as a whole but is not the only explicitly stated conclusion in the argument.",
          "C": "It is a statement that the argument is intended to support but is not the conclusion of the argument as a whole.",
          "D": "It is used to support the only conclusion in the argument.",
          "E": "It provides a causal explanation of the phenomenon described by the conclusion of the argument as a whole, but it is not intended to provide support for that conclusion."
        },
        "featuredWhy": "The meteorologist gives no evidence for the marked rule itself. It is offered as support for the forecast.",
        "creditedWhy": "The marked rule connects cloud size with heavy rain and helps establish the forecast. The forecast is the only conclusion."
      },
      "variant": null,
      "repeat": 12
    },
    {
      "number": 14,
      "prompt": "It is a statement for which some evidence is provided and that itself is offered as support for the conclusion of the argument as a whole.",
      "keywords": [
        "evidence",
        "provided",
        "support",
        "conclusion",
        "whole"
      ],
      "translation": "The statement has its own support, and it also supports the main conclusion. It is an intermediate conclusion.",
      "requirements": [
        "At least one statement in the stimulus must support it.",
        "It must be offered as support for the main conclusion.",
        "It must not be the main conclusion itself."
      ],
      "example": {
        "stimulus": "All practicing lawyers must have passed the bar. John is a partner at a prestigious law firm and therefore he is a practicing lawyer, so he must have passed the bar.",
        "underline": "he is a practicing lawyer",
        "explanation": "The marked claim that John is a practicing lawyer is supported by his being a partner at a law firm. It in turn supports the main conclusion, that he must have passed the bar. That makes it the intermediate conclusion."
      },
      "bank": null,
      "variant": null,
      "repeat": null
    },
    {
      "number": 15,
      "prompt": "It is the conclusion of the argument as a whole and is supported by another statement for which support is offered.",
      "keywords": [
        "conclusion",
        "whole",
        "supported",
        "support",
        "offered"
      ],
      "translation": "The statement is the main conclusion, and the statement that supports it is itself supported by yet another statement.",
      "requirements": [
        "The quoted statement must be the main conclusion of the argument.",
        "It must be supported by another statement (an intermediate conclusion).",
        "That supporting statement must itself have support (a premise)."
      ],
      "example": {
        "stimulus": "All practicing lawyers must have passed the bar. John is a partner at a prestigious law firm and therefore he is a practicing lawyer, so he must have passed the bar.",
        "underline": "he must have passed the bar.",
        "explanation": "John must have passed the bar is the main conclusion. It is supported by John being a practicing lawyer (an intermediate conclusion). The intermediate conclusion is itself supported by John being a partner at a prestigious law firm."
      },
      "bank": {
        "qid": "PT153-S3-Q8",
        "featured": "D",
        "credited": "A",
        "target": "Any conceivable form of life depends on the presence of adequate amounts of chemical elements heavier than hydrogen and helium",
        "stimulus": "Astronomer: Conditions in our solar system have probably favored the emergence of life more than conditions in most other solar systems of similar age. Any conceivable form of life depends on the presence of adequate amounts of chemical elements heavier than hydrogen and helium, and our sun has an unusually high abundance of these heavier elements for its age.",
        "prompt": "Which one of the following most accurately describes the role played in the astronomer's argument by the claim that any conceivable form of life depends on chemical elements heavier than hydrogen and helium?",
        "choices": {
          "A": "It is a statement for which no evidence is provided and that is part of the evidence offered for the argument's only conclusion.",
          "B": "It is a statement for which no evidence is provided and that is offered as support for another statement that in turn is offered as support for the conclusion of the argument as a whole.",
          "C": "It is a statement for which some evidence is provided and that itself is offered as support for the conclusion of the argument as a whole.",
          "D": "It is the conclusion of the argument as a whole and is supported by another statement for which support is offered.",
          "E": "It is one of two conclusions in the argument, neither of which is offered as support for the other."
        },
        "featuredWhy": "The marked claim is a premise. The first sentence draws the conclusion about conditions in our solar system.",
        "creditedWhy": "The astronomer gives no evidence for the marked claim. It works with the sun’s unusual abundance of heavier elements to support the sole conclusion."
      },
      "variant": null,
      "repeat": null
    }
  ],
  "historical": {
    "qid": "PT153-S3-Q8",
    "featured": "C",
    "credited": "A",
    "target": "Any conceivable form of life depends on the presence of adequate amounts of chemical elements heavier than hydrogen and helium",
    "stimulus": "Astronomer: Conditions in our solar system have probably favored the emergence of life more than conditions in most other solar systems of similar age. Any conceivable form of life depends on the presence of adequate amounts of chemical elements heavier than hydrogen and helium, and our sun has an unusually high abundance of these heavier elements for its age.",
    "prompt": "Which one of the following most accurately describes the role played in the astronomer's argument by the claim that any conceivable form of life depends on chemical elements heavier than hydrogen and helium?",
    "choices": {
      "A": "It is a statement for which no evidence is provided and that is part of the evidence offered for the argument's only conclusion.",
      "B": "It is a statement for which no evidence is provided and that is offered as support for another statement that in turn is offered as support for the conclusion of the argument as a whole.",
      "C": "It is a statement for which some evidence is provided and that itself is offered as support for the conclusion of the argument as a whole.",
      "D": "It is the conclusion of the argument as a whole and is supported by another statement for which support is offered.",
      "E": "It is one of two conclusions in the argument, neither of which is offered as support for the other."
    },
    "featuredWhy": "The original choice C describes a claim that receives support and then supports the main conclusion. The marked claim receives no support in this passage.",
    "creditedWhy": "The astronomer offers the marked claim as given. It combines with the claim about the sun’s abundance of heavier elements to support the first sentence."
  }
};

const BREAKDOWNS = [
  {
    "phrases": [
      [
        "illustrate",
        "Give an example you could point to."
      ],
      [
        "general principle",
        "A rule that applies across cases."
      ],
      [
        "presupposes",
        "The reasoning needs that rule to hold."
      ]
    ],
    "example": "The library should waive Maya’s late fee because a scanner error made her on-time return look late. For example, when the same error wrongly triggered a fee on Leo’s account, the library waived his fee.",
    "reasoning": "The argument relies on the rule that patrons should be excused from fees caused by library errors. The second sentence illustrates that rule in action: the library waived Leo’s fee because the error was the library’s."
  },
  {
    "phrases": [
      [
        "illustration of a premise",
        "A particular case that shows a supporting claim in action."
      ],
      [
        "used to support the conclusion",
        "The general claim helps justify what the author wants you to accept."
      ]
    ],
    "example": "A bus took 25 minutes after the city added a bus lane, down from 40 minutes on the same route. Dedicated bus lanes shorten bus trips. The city should add another one.",
    "reasoning": "The shorter trip illustrates the premise about bus lanes. That premise supports the proposal to add another lane."
  },
  {
    "phrases": [
      [
        "counter",
        "Answer or push back against an objection."
      ],
      [
        "consideration",
        "A fact or concern someone could raise."
      ],
      [
        "might be taken to undermine",
        "Could make the conclusion look weaker."
      ]
    ],
    "example": "Reopening the library on Sundays is worthwhile. It will cost extra to staff, but a grant covers the entire staffing bill.",
    "reasoning": "The staffing cost could count against reopening. The grant answers that concern."
  },
  {
    "phrases": [
      [
        "makes an observation",
        "Points to a fact someone could offer as evidence."
      ],
      [
        "insufficient to justify",
        "The author says the fact is too weak to establish the claim."
      ],
      [
        "concludes is false",
        "The author also rejects the claim itself."
      ]
    ],
    "example": "The bakery’s lights are on. That alone is no reason to think it is open because an automatic timer turns them on. The door is locked and a sign says it is closed today. So the bakery is closed.",
    "reasoning": "The lights are the observation. The timer explains why that observation cannot settle whether the bakery is open. The locked door and sign support the conclusion that it is closed."
  },
  {
    "phrases": [
      [
        "describes a phenomenon",
        "States the result or event that needs explaining."
      ],
      [
        "conclusion is offered as an explanation",
        "The author’s main claim proposes why that result occurred."
      ]
    ],
    "example": "All three clocks in the hall stopped at noon. They share an electrical circuit, and its breaker had tripped. The power interruption probably stopped the clocks.",
    "reasoning": "The clocks stopping is what happened. The final sentence gives the proposed reason."
  },
  {
    "phrases": [
      [
        "general principle",
        "A rule broad enough to apply in many cases."
      ],
      [
        "whose validity the argument questions",
        "The author challenges whether the rule holds."
      ]
    ],
    "example": "Some say a town should always choose its cheapest contractor. But a low bid may exclude required repairs, making the final cost much higher.",
    "reasoning": "The cheapest-contractor rule is general. The example gives the reader a reason to doubt it."
  },
  {
    "phrases": [
      [
        "denies",
        "Says a claim is false."
      ],
      [
        "takes to be assumed",
        "Identifies what the other reasoning takes for granted."
      ],
      [
        "reasoning it rejects",
        "The author is responding to someone else’s line of reasoning."
      ]
    ],
    "example": "Nora says the train must be on time because her app shows no delay. Leo replies, “That app doesn’t always report delays right away.”",
    "reasoning": "Nora’s inference relies on the app reporting delays promptly. Leo challenges that assumption. His point leaves open whether the train is on time."
  },
  {
    "phrases": [
      [
        "no justification is provided",
        "The author gives no evidence for this claim."
      ],
      [
        "required to establish",
        "The argument needs the claim for its reasoning to work."
      ],
      [
        "main conclusion",
        "The overall claim the author is trying to establish."
      ]
    ],
    "example": "Eva can join this workshop only if she is registered. Eva is registered and has paid the fee, so she can join.",
    "reasoning": "The author gives no evidence that Eva is registered. Without registration the stated requirement fails, so this argument cannot establish that she can join."
  },
  {
    "phrases": [
      [
        "justification is provided",
        "The author gives a reason to accept this claim."
      ],
      [
        "if true, establishes the truth",
        "Once the claim is accepted, the main conclusion follows under the argument’s stated rule."
      ],
      [
        "main conclusion",
        "The overall claim the author is trying to prove."
      ]
    ],
    "example": "Every tenant on the lease gets a building key. Mara’s name appears on a signed copy of the lease, so she is a tenant on the lease. Therefore, she gets a key.",
    "reasoning": "The signed copy supports the claim that Mara is a tenant. Accept that claim and the rule gives you the key conclusion."
  },
  {
    "phrases": [
      [
        "purports",
        "Claims or sets out to do something. It can fall short."
      ],
      [
        "explain",
        "Account for why the fact or result occurred."
      ]
    ],
    "example": "The queue at the café doubled on Tuesday. A conference next door released everyone for lunch at noon, which likely explains the unusually long line.",
    "reasoning": "The long line is what needs explaining. The conference is what the argument offers to explain it."
  },
  {
    "phrases": [
      [
        "hypothesis",
        "A proposed claim or explanation to be tested."
      ],
      [
        "attempts to undermine",
        "Tries to make the hypothesis less convincing."
      ],
      [
        "sufficiency of the evidence",
        "Asks whether the evidence is enough to support the hypothesis."
      ]
    ],
    "example": "The gardener suggests that a new fertilizer made the roses bloom early. But every treated rose was also in the warmest part of the greenhouse.",
    "reasoning": "The claim about fertilizer is the hypothesis. The greenhouse setup makes the evidence too weak to tell whether fertilizer caused the early bloom."
  },
  {
    "phrases": [
      [
        "conclusion of the argument as a whole",
        "The main point the author wants you to accept."
      ],
      [
        "not the only",
        "At least one more conclusion appears."
      ],
      [
        "explicitly stated",
        "The other conclusion must actually appear in the text."
      ]
    ],
    "example": "The box has a valid return label, so it qualifies for free shipping. Every return that qualifies for free shipping can go through the prepaid drop box. Therefore, this box can go in the prepaid drop box.",
    "reasoning": "The drop-box claim is the main conclusion. The author also explicitly concludes that the box qualifies for free shipping."
  },
  {
    "phrases": [
      [
        "intended to support",
        "The author gives a reason to accept this statement."
      ],
      [
        "not the conclusion … as a whole",
        "The overall point of the argument is elsewhere."
      ]
    ],
    "example": "The west path floods after storms, as shown by last month’s park logs. A trail that regularly floods is unreliable for commuters, so the town should route the commuter trail along the east path.",
    "reasoning": "The logs support the claim about flooding. The decision to route the trail east is the main conclusion."
  },
  {
    "phrases": [
      [
        "some evidence is provided",
        "The author offers a reason to believe the statement."
      ],
      [
        "itself is offered as support for the conclusion … as a whole",
        "The statement then helps prove the author’s overall conclusion."
      ]
    ],
    "example": "The annex has space for 40 readers. So it can hold the book club’s growing membership. The library should move its book club to the annex.",
    "reasoning": "The seating figure supports the claim that the annex can hold the club. That claim in turn supports the proposal to move the club, which is the main conclusion. The middle claim is the intermediate conclusion."
  },
  {
    "phrases": [
      [
        "conclusion of the argument as a whole",
        "The statement is the main point."
      ],
      [
        "supported by another statement",
        "A separate claim gives a reason to believe the main point."
      ],
      [
        "for which support is offered",
        "That supporting claim has evidence of its own."
      ]
    ],
    "example": "Maintenance logs show the elevator failed four times this month, so the elevator is unreliable. The building should replace it.",
    "reasoning": "The logs support the finding that the elevator is unreliable. That finding in turn supports the main recommendation to replace it."
  }
];
