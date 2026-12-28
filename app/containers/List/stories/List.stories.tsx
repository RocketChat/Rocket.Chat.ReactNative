import { FlatList } from 'react-native';

import * as List from '..';
import SafeAreaView from '~/containers/SafeAreaView';
import { longText } from '~/.rnstorybook/utils';
import { ThemeContext, type TSupportedThemes } from '~/theme';
import {
	BASE_ROW_HEIGHT,
	BASE_ROW_HEIGHT_CONDENSED,
	FONT_SCALE_LIMIT,
	ResponsiveLayoutContext
} from '~/lib/hooks/useResponsiveLayout/useResponsiveLayout';
import { themes } from '~/lib/constants/colors';

export default {
	title: 'List'
};

export const TitleAndSubtitle = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
			<List.Item title='Chats' />
			<List.Separator />
			<List.Item title='Chats' subtitle='All' />
			<List.Separator />
			<List.Item title={longText} subtitle={longText} translateTitle={false} translateSubtitle={false} testID='test-id' />
			<List.Separator />
			<List.Item title={longText} subtitle={longText} translateTitle={false} translateSubtitle={false} numberOfLines={1} />
			<List.Separator />
		</List.Section>
	</List.Container>
);

export const Alert = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
			<List.Item title='Chats' alert />
			<List.Separator />
			<List.Item title={longText} translateTitle={false} translateSubtitle={false} alert />
			<List.Separator />
			<List.Item title='Chats' right={() => <List.Icon name='emoji' />} alert />
			<List.Separator />
			<List.Item
				title={longText}
				translateTitle={false}
				translateSubtitle={false}
				right={() => <List.Icon name='emoji' />}
				alert
			/>
			<List.Separator />
		</List.Section>
	</List.Container>
);

export const Pressable = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
			<List.Item title='Press me' onPress={() => alert('Hi there!')} translateTitle={false} />
			<List.Separator />
			<List.Item title={"I'm disabled"} onPress={() => alert('Hi there!')} disabled translateTitle={false} />
			<List.Separator />
		</List.Section>
	</List.Container>
);

export const Header = () => (
	<List.Container>
		<List.Section>
			<List.Header title='Chats' />
			<List.Header title={longText} translateTitle={false} />
		</List.Section>
	</List.Container>
);

export const Icon = () => (
	<List.Container>
		<List.Section>
			<List.Icon name='emoji' />
		</List.Section>
	</List.Container>
);

export const Separator = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
		</List.Section>
	</List.Container>
);

export const Radio = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
			<List.Radio
				translateTitle={false}
				translateSubtitle={false}
				title='Option 1'
				value='option1'
				isSelected={true}
				onPress={() => alert('Option 1 selected')}
			/>
			<List.Separator />
			<List.Radio
				translateTitle={false}
				translateSubtitle={false}
				title='Option 2'
				value='option2'
				isSelected={false}
				onPress={() => alert('Option 2 selected')}
			/>
			<List.Separator />
			<List.Radio
				translateTitle={false}
				translateSubtitle={false}
				title='Option 3'
				value='option3'
				isSelected={false}
				onPress={() => alert('Option 3 selected')}
			/>
			<List.Separator />
			<List.Radio
				title={longText}
				subtitle={longText}
				value='option4'
				isSelected={true}
				translateTitle={false}
				translateSubtitle={false}
				onPress={() => alert('Option 4 selected')}
			/>
			<List.Separator />
		</List.Section>
	</List.Container>
);

export const SectionAndInfo = () => (
	<SafeAreaView>
		<List.Container>
			<List.Section>
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
			</List.Section>
			<List.Section>
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
			</List.Section>
			<List.Section title='Chats'>
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
				<List.Info info='Chats' />
			</List.Section>
			<List.Section title={longText} translateTitle={false}>
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
				<List.Item title='Section Item' translateTitle={false} />
				<List.Separator />
				<List.Info info={longText} translateInfo={false} />
			</List.Section>
		</List.Container>
	</SafeAreaView>
);

export const ListItemWithRightContainerStyle = () => (
	<List.Item
		title='Chats'
		subtitle='All'
		onPress={() => alert('Hi')}
		left={() => <List.Icon name='emoji' />}
		right={() => <List.Icon name='emoji' />}
		rightContainerStyle={{ borderWidth: 2, borderRadius: 4 }}
	/>
);

export const WithIcon = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
			<List.Item title='Icon Left' translateTitle={false} left={() => <List.Icon name='emoji' />} />
			<List.Separator />
			<List.Item title='Icon Right' translateTitle={false} right={() => <List.Icon name='emoji' />} />
			<List.Separator />
			<List.Item
				title={longText}
				subtitle={longText}
				translateTitle={false}
				translateSubtitle={false}
				left={() => <List.Icon name='emoji' />}
				right={() => <List.Icon name='emoji' />}
			/>
			<List.Separator />
			<List.Item title='Show Action Indicator' translateTitle={false} showActionIndicator />
			<List.Separator />
		</List.Section>
	</List.Container>
);

export const WithCustomColors = () => (
	<List.Container>
		<List.Section>
			<List.Separator />
			<List.Item title='Chats' color='red' />
			<List.Separator />
			<List.Item
				title='Press me!'
				color='white'
				onPress={() => alert('Press')}
				backgroundColor='red'
				underlayColor='green'
				translateTitle={false}
			/>
			<List.Separator />
		</List.Section>
	</List.Container>
);

const ListItemFull = ({ ...props }) => (
	<List.Item
		title='Chats'
		subtitle='All'
		onPress={() => alert('Hi')}
		left={() => <List.Icon name='emoji' />}
		right={() => <List.Icon name='emoji' />}
		{...props}
	/>
);

const ListFull = () => (
	<SafeAreaView>
		<List.Container>
			<List.Section title='Chats'>
				<List.Separator />
				<ListItemFull />
				<List.Separator />
				<ListItemFull disabled />
				<List.Separator />
				<List.Info info='Chats' />
			</List.Section>
			<List.Section title='Chats'>
				<List.Separator />
				<ListItemFull />
				<List.Separator />
				<ListItemFull disabled />
				<List.Separator />
				<List.Info info='Chats' />
			</List.Section>
		</List.Container>
	</SafeAreaView>
);

const ThemeStory = ({ theme }: { theme: TSupportedThemes }) => (
	<ThemeContext.Provider value={{ theme, colors: themes[theme] }}>
		<ListFull />
	</ThemeContext.Provider>
);

export const WithDarkTheme = () => <ThemeStory theme='dark' />;

export const WithBlackTheme = () => <ThemeStory theme='black' />;

const FontStory = ({ fontScale }: { fontScale: number }) => (
	<ResponsiveLayoutContext.Provider
		value={{
			fontScale,
			width: 350,
			height: 800,
			isLargeFontScale: fontScale > FONT_SCALE_LIMIT,
			fontScaleLimited: Math.min(fontScale, FONT_SCALE_LIMIT),
			rowHeight: BASE_ROW_HEIGHT * fontScale,
			rowHeightCondensed: BASE_ROW_HEIGHT_CONDENSED * fontScale
		}}>
		<ListFull />
	</ResponsiveLayoutContext.Provider>
);

/**
 * It's going to test height only.
 * Font scale on text and icons is applied based on OS setting
 */
export const WithSmallFont = () => <FontStory fontScale={0.8} />;

export const WithBiggerFont = () => <FontStory fontScale={1.5} />;

export const WithFlatList = () => (
	<SafeAreaView>
		<FlatList
			data={[...Array(30).keys()]}
			contentContainerStyle={List.styles.contentContainerStyleFlatList}
			renderItem={({ item }) => <List.Item title={item.toString()} translateTitle={false} />}
			ListHeaderComponent={List.Separator}
			ListFooterComponent={List.Separator}
			ItemSeparatorComponent={List.Separator}
		/>
	</SafeAreaView>
);
